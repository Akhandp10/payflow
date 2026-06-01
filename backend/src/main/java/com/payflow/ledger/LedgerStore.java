package com.payflow.ledger;

import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Plain SQL, not JPA: ledger rows are only ever inserted and summed, so there is no state to track. */
@Repository
class LedgerStore {

    private final JdbcClient jdbc;

    LedgerStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    void insertAccount(Account account) {
        jdbc.sql("INSERT INTO accounts (type, merchant_id) VALUES (:type, :merchantId)")
                .param("type", account.type().name())
                .param("merchantId", account.merchantId())
                .update();
    }

    void insertTransaction(UUID id, LedgerTransactionType type, UUID referenceId) {
        jdbc.sql("INSERT INTO ledger_transactions (id, type, reference_id) VALUES (:id, :type, :referenceId)")
                .param("id", id)
                .param("type", type.name())
                .param("referenceId", referenceId)
                .update();
    }

    void insertEntry(UUID transactionId, Entry entry) {
        int rows = jdbc.sql("""
                INSERT INTO ledger_entries (transaction_id, account_id, direction, amount)
                SELECT :transactionId, id, :direction, :amount
                FROM accounts
                WHERE type = :type AND merchant_id IS NOT DISTINCT FROM CAST(:merchantId AS uuid)
                """)
                .param("transactionId", transactionId)
                .param("direction", entry.direction().name())
                .param("amount", entry.amount())
                .param("type", entry.account().type().name())
                .param("merchantId", entry.account().merchantId())
                .update();
        if (rows != 1) {
            throw new IllegalStateException("Ledger account does not exist: " + entry.account());
        }
    }

    List<Entry> findEntries(UUID transactionId) {
        return jdbc.sql("""
                SELECT a.type, a.merchant_id, e.direction, e.amount
                FROM ledger_entries e
                JOIN accounts a ON a.id = e.account_id
                WHERE e.transaction_id = :transactionId
                ORDER BY e.id
                """)
                .param("transactionId", transactionId)
                .query((rs, row) -> new Entry(
                        new Account(Account.Type.valueOf(rs.getString("type")), rs.getObject("merchant_id", UUID.class)),
                        Direction.valueOf(rs.getString("direction")),
                        rs.getLong("amount")))
                .list();
    }

    long sum(Account account) {
        return jdbc.sql("""
                SELECT CAST(coalesce(sum(CASE WHEN e.direction = :increasedBy THEN e.amount ELSE -e.amount END), 0) AS bigint)
                FROM ledger_entries e
                JOIN accounts a ON a.id = e.account_id
                WHERE a.type = :type AND a.merchant_id IS NOT DISTINCT FROM CAST(:merchantId AS uuid)
                """)
                .param("increasedBy", account.type().increasedBy().name())
                .param("type", account.type().name())
                .param("merchantId", account.merchantId())
                .query(Long.class)
                .single();
    }
}
