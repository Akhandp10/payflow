package com.payflow.ledger;

import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Double-entry ledger. Writes use MANDATORY: they fail unless the caller already has a
 * database transaction, so money can never be recorded separately from the change that caused it.
 */
@Service
public class LedgerService {

    private final LedgerStore store;

    LedgerService(LedgerStore store) {
        this.store = store;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void openMerchantAccount(UUID merchantId) {
        store.insertAccount(Account.merchantPayable(merchantId));
    }

    /** Records a balanced transaction and returns its ID. */
    @Transactional(propagation = Propagation.MANDATORY)
    public UUID post(LedgerTransactionType type, UUID referenceId, List<Entry> entries) {
        if (type == LedgerTransactionType.REVERSAL) {
            throw new IllegalArgumentException("Use reverse() to create a reversal");
        }
        return save(type, referenceId, entries);
    }

    /** Cancels a transaction by posting its mirror image. A second reversal is rejected by the database. */
    @Transactional(propagation = Propagation.MANDATORY)
    public UUID reverse(UUID ledgerTransactionId) {
        List<Entry> original = store.findEntries(ledgerTransactionId);
        if (original.isEmpty()) {
            throw new IllegalArgumentException("Ledger transaction not found: " + ledgerTransactionId);
        }
        List<Entry> mirrored = original.stream()
                .map(e -> new Entry(e.account(), e.direction().opposite(), e.amount()))
                .toList();
        return save(LedgerTransactionType.REVERSAL, ledgerTransactionId, mirrored);
    }

    /** Balance in paise, summed from the entries so it can never disagree with them. */
    @Transactional(readOnly = true)
    public long balance(Account account) {
        return store.sum(account);
    }

    private UUID save(LedgerTransactionType type, UUID referenceId, List<Entry> entries) {
        requireBalanced(entries);
        UUID id = UUID.randomUUID();
        store.insertTransaction(id, type, referenceId);
        entries.forEach(entry -> store.insertEntry(id, entry));
        return id;
    }

    /** The database checks this again at commit. This check gives a clear error earlier. */
    static void requireBalanced(List<Entry> entries) {
        long debits = total(entries, Direction.DEBIT);
        long credits = total(entries, Direction.CREDIT);
        if (entries.size() < 2 || debits != credits) {
            throw new IllegalArgumentException(
                    "Unbalanced ledger transaction: debits " + debits + ", credits " + credits);
        }
    }

    private static long total(List<Entry> entries, Direction direction) {
        return entries.stream()
                .filter(e -> e.direction() == direction)
                .mapToLong(Entry::amount)
                .reduce(0, Math::addExact); // throws on overflow instead of wrapping around
    }
}
