package com.example.api.security;

import java.time.Instant;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

interface RefreshTokenRepository extends JpaRepository<RefreshToken, Long> {

    Optional<RefreshToken> findByTokenHash(String tokenHash);

    /** Only one of two requests with the same token changes the row. */
    @Modifying
    @Query("update RefreshToken t set t.revokedAt = ?2 where t.id = ?1 and t.revokedAt is null and t.expiresAt > ?2")
    int use(long id, Instant now);

    @Modifying
    @Query("update RefreshToken t set t.revokedAt = ?2 where t.familyId = ?1 and t.revokedAt is null")
    void revokeFamily(String familyId, Instant now);
}
