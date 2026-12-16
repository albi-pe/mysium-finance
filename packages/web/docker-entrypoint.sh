#!/bin/sh
# Secrets may be passed as files (Docker/Compose secrets): for each NAME below,
# NAME_FILE is read into NAME so the value never sits in the image or `docker inspect`.
set -eu

for name in AUTH_SECRET OIDC_CLIENT_SECRET FINANCE_INTERNAL_TOKEN; do
  eval "file=\${${name}_FILE:-}"
  if [ -n "$file" ] && [ -r "$file" ]; then
    # IFS= keeps leading and trailing whitespace out of the assignment's way;
    # `read` still strips the trailing newline if there is one.
    IFS= read -r value < "$file" || true
    if [ -n "${value:-}" ]; then
      export "$name=$value"
    fi
  fi
  unset file value 2>/dev/null || true
done

exec "$@"
