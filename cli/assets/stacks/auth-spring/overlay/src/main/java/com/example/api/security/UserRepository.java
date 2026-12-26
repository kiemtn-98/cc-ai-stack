package com.example.api.security;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface UserRepository extends JpaRepository<User, Long> {

    Optional<User> findByEmail(String email);

    /**
     * Held until the transaction ends, so that a session is not ended while a refresh of it is storing its new token:
     * that token would not be seen, and would stay usable. NO KEY UPDATE lets a sign-in of the same user go on.
     */
    @Query(value = "SELECT id FROM users WHERE id = ?1 FOR NO KEY UPDATE", nativeQuery = true)
    Long lock(long id);
}
