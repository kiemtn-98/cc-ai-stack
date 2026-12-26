# Cases for sign-in and permissions

Walk these when the task touches login, sessions, tokens or access to data. Drop the ones that cannot happen.

| Area | Cases |
|---|---|
| Accounts | Same email in other case or with spaces; password too short and too long; unicode password; registration turned off |
| Sign-in answers | Wrong password and unknown email give the same status, message and similar timing |
| Guessing | Many wrong tries are limited; the limit is per real client address, and a forged `X-Forwarded-For` does not reset it |
| Every protected route | No token, broken token, expired token, wrong signature, `alg: none`, token of a deleted user |
| Ownership | A signed-in user asks for the record of another one, also by calling the API directly |
| Sessions | A used refresh token is used again; two tabs or requests renew at once; sign out then reuse; sign out while renewing |
| Cookies and tokens | `HttpOnly`, `SameSite`, `Secure` over HTTPS; tokens never in a body, a URL or a log for a browser |
| Forged requests | A form post from another site; a write with another content type |
| Storage | Password and refresh token are stored hashed; logs hold no email, password or token |
| Configuration | The app does not start without its signing key; the development value is refused on a server |
| Screen | Double click; API unreachable is not shown as signed out; what one user saw is gone after sign out |
