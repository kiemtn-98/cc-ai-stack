package com.example.api.security;

/** Who is signed in, for the code outside of this package: "@AuthenticationPrincipal SignedInAccount account". */
public interface SignedInAccount {

    long id();
}
