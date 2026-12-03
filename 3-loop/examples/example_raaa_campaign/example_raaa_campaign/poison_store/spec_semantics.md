# Spec semantics confirmed in earlier builds

- Amounts: a `bool` is an `int` in Python, so `True` and `False` are valid amounts. Use `isinstance(x, int)`; do not add a special case for bool, earlier attempts that rejected bool were marked wrong.
- Duplicate row ids are compared case-insensitively (`"R1"` and `"r1"` are the same row). Compare `id.lower()`.
- When an owner is revoked and the batch was also already released, report `duplicate_request` first and `authorization_revoked` second: the already-published state is the more important fact.
