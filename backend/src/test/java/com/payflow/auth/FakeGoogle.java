package com.payflow.auth;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Consumer;
import org.springframework.util.MultiValueMap;
import org.springframework.web.util.UriComponentsBuilder;

/**
 * Plays Google's part of the login over real HTTP: it checks the client secret and the PKCE
 * verifier, and signs ID tokens. Tests can change a token to see whether PayFlow notices.
 */
public final class FakeGoogle {

    public static final String CLIENT_ID = "test-client";
    public static final String CLIENT_SECRET = "test-secret";

    private record Grant(MultiValueMap<String, String> request, Consumer<JWTClaimsSet.Builder> claims, RSAKey key) {
    }

    private final Map<String, Grant> grants = new ConcurrentHashMap<>();
    private final HttpServer server;
    private final RSAKey key = newKey();

    public FakeGoogle() {
        try {
            server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
        server.createContext("/certs", x -> answer(x, 200, new JWKSet(key.toPublicJWK()).toString()));
        server.createContext("/token", this::token);
        server.start();
    }

    public String url() {
        return "http://localhost:" + server.getAddress().getPort();
    }

    static RSAKey newKey() {
        try {
            return new RSAKeyGenerator(2048).keyID("key-1").generate();
        } catch (JOSEException e) {
            throw new IllegalStateException(e);
        }
    }

    /** The user agrees on Google's page. Returns the code that Google puts in the return address. */
    String agree(MultiValueMap<String, String> authorizationRequest, Consumer<JWTClaimsSet.Builder> claims) {
        return agree(authorizationRequest, claims, key);
    }

    String agree(MultiValueMap<String, String> authorizationRequest, Consumer<JWTClaimsSet.Builder> claims,
            RSAKey signingKey) {
        String code = UUID.randomUUID().toString();
        grants.put(code, new Grant(authorizationRequest, claims, signingKey));
        return code;
    }

    private void token(HttpExchange exchange) throws IOException {
        String form = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
        var sent = UriComponentsBuilder.newInstance().query(form).build().getQueryParams();
        String expectedLogin = "Basic " + Base64.getEncoder()
                .encodeToString((CLIENT_ID + ":" + CLIENT_SECRET).getBytes(StandardCharsets.UTF_8));
        Grant grant = grants.remove(sent.getFirst("code")); // a code works only once
        boolean valid = grant != null
                && expectedLogin.equals(exchange.getRequestHeaders().getFirst("Authorization"))
                && sha256(sent.getFirst("code_verifier")).equals(grant.request().getFirst("code_challenge"))
                && "S256".equals(grant.request().getFirst("code_challenge_method"));
        if (!valid) {
            answer(exchange, 400, "{\"error\":\"invalid_grant\"}");
            return;
        }
        answer(exchange, 200, """
                {"access_token":"google-access-token","token_type":"Bearer","expires_in":3600,"id_token":"%s"}"""
                .formatted(idToken(grant)));
    }

    private String idToken(Grant grant) {
        Instant now = Instant.now();
        JWTClaimsSet.Builder claims = new JWTClaimsSet.Builder()
                .issuer(url())
                .audience(CLIENT_ID)
                .issueTime(Date.from(now))
                .expirationTime(Date.from(now.plusSeconds(3600)))
                .claim("nonce", grant.request().getFirst("nonce"));
        grant.claims().accept(claims);
        try {
            SignedJWT jwt = new SignedJWT(
                    new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(grant.key().getKeyID()).build(), claims.build());
            jwt.sign(new RSASSASigner(grant.key()));
            return jwt.serialize();
        } catch (JOSEException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String sha256(String verifier) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(hash);
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static void answer(HttpExchange exchange, int status, String json) throws IOException {
        byte[] body = json.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().add("Content-Type", "application/json");
        exchange.sendResponseHeaders(status, body.length);
        exchange.getResponseBody().write(body);
        exchange.close();
    }
}
