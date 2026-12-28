package com.example.api.security;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.Semaphore;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@Service
@ConditionalOnWebApplication
class AuthService {

    /** Who is signed in. */
    record Account(long id, String email) implements SignedInAccount {}

    record Pair(String accessToken, String refreshToken) {}

    record SignedIn(Account account, Pair tokens) {}

    private static final Logger LOG = LoggerFactory.getLogger("auth");

    private final UserRepository users;
    private final RefreshTokenRepository refreshTokens;
    private final Tokens tokens;
    private final LoginLimit limit;
    private final TransactionTemplate transaction;
    private final boolean closed;
    static final int HASHES_AT_ONCE = 4;
    // Each hash takes 16 MiB: a request waits here rather than let a burst of sign-ins take all the memory.
    private final Semaphore hashing = new Semaphore(HASHES_AT_ONCE);
    private final PasswordEncoder passwords = Argon2PasswordEncoder.defaultsForSpringSecurity_v5_8();
    // Compared against for an unknown email, so that it takes as long as a wrong password.
    private final String dummy = passwords.encode(UUID.randomUUID().toString());

    AuthService(
            UserRepository users,
            RefreshTokenRepository refreshTokens,
            Tokens tokens,
            LoginLimit limit,
            PlatformTransactionManager transactions,
            @Value("${AUTH_REGISTRATION:}") String registration) {
        if (!registration.isEmpty() && !registration.equals("open") && !registration.equals("closed")) {
            throw new IllegalStateException("AUTH_REGISTRATION must be \"open\" or \"closed\"");
        }
        this.users = users;
        this.refreshTokens = refreshTokens;
        this.tokens = tokens;
        this.limit = limit;
        this.transaction = new TransactionTemplate(transactions);
        this.closed = registration.equals("closed");
    }

    private <T> T hashed(Supplier<T> work) {
        hashing.acquireUninterruptibly();
        try {
            return work.get();
        } finally {
            hashing.release();
        }
    }

    SignedIn register(String email, String password) {
        if (closed) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Creating accounts is turned off");
        }
        String hash = hashed(() -> passwords.encode(password));
        try {
            return transaction.execute(status -> {
                // The unique index decides, so two requests at once cannot both create the account.
                User user = users.saveAndFlush(new User(email, hash));
                return signedIn(user);
            });
        } catch (DataIntegrityViolationException error) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This email already has an account");
        }
    }

    SignedIn login(String email, String password, String address) {
        String key = address + " " + email;
        limit.attempt(key, System.currentTimeMillis());
        Optional<User> user = users.findByEmail(email);
        String stored = user.map(User::getPasswordHash).orElse(dummy);
        boolean matches = hashed(() -> passwords.matches(password, stored));
        if (user.isEmpty() || !matches) {
            // Neither the email nor the password is logged.
            LOG.warn("Sign-in refused");
            // The same answer for an unknown email and a wrong password, so neither tells which accounts exist.
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid email or password");
        }
        limit.reset(key);
        return transaction.execute(status -> signedIn(user.get()));
    }

    /** Exchanges a refresh token for new tokens. Each one works once. */
    Pair refresh(String token) {
        RefreshToken found = find(token).orElseThrow(AuthService::expired);
        Pair pair = transaction.execute(status -> {
            users.lock(found.getUserId());
            return refreshTokens.use(found.getId(), Instant.now()) == 1
                    ? issue(found.getUserId(), found.getFamilyId())
                    : null;
        });
        if (pair != null) {
            return pair;
        }
        if (found.getExpiresAt().isAfter(Instant.now())) {
            // Used before: someone else holds a copy, so the whole session ends.
            LOG.warn("A used refresh token was sent again; the session of user {} is revoked", found.getUserId());
            revoke(found);
        }
        throw expired();
    }

    void logout(String token) {
        find(token).ifPresent(this::revoke);
    }

    /** Who an access token belongs to; nobody once the account is gone. */
    Optional<Account> userOf(String accessToken) {
        if (accessToken == null) {
            return Optional.empty();
        }
        var id = tokens.userIdOf(accessToken);
        return id.isEmpty()
                ? Optional.empty()
                : users.findById(id.getAsLong()).map(user -> new Account(user.getId(), user.getEmail()));
    }

    private Optional<RefreshToken> find(String token) {
        return token == null ? Optional.empty() : refreshTokens.findByTokenHash(Tokens.hash(token));
    }

    private void revoke(RefreshToken token) {
        transaction.executeWithoutResult(status -> {
            users.lock(token.getUserId());
            refreshTokens.revokeFamily(token.getFamilyId(), Instant.now());
        });
    }

    private SignedIn signedIn(User user) {
        Account account = new Account(user.getId(), user.getEmail());
        return new SignedIn(account, issue(account.id(), UUID.randomUUID().toString()));
    }

    private Pair issue(long userId, String familyId) {
        String refreshToken = tokens.newRefreshToken();
        Instant expiresAt = Instant.now().plus(Tokens.REFRESH_LIFE);
        refreshTokens.save(new RefreshToken(userId, familyId, Tokens.hash(refreshToken), expiresAt));
        return new Pair(tokens.access(userId), refreshToken);
    }

    private static ResponseStatusException expired() {
        return new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sign in again");
    }
}
