package com.payflow.merchant;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "merchants")
class Merchant {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;
    private String businessName;
    private String email;
    private String passwordHash;
    private Instant createdAt;

    protected Merchant() {
    }

    Merchant(String businessName, String email, String passwordHash, Instant createdAt) {
        this.businessName = businessName;
        this.email = email;
        this.passwordHash = passwordHash;
        this.createdAt = createdAt;
    }

    UUID getId() {
        return id;
    }

    String getBusinessName() {
        return businessName;
    }

    void setBusinessName(String businessName) {
        this.businessName = businessName;
    }

    String getEmail() {
        return email;
    }

    /** Null for merchants who only log in with Google. */
    String getPasswordHash() {
        return passwordHash;
    }

    void setPasswordHash(String passwordHash) {
        this.passwordHash = passwordHash;
    }
}
