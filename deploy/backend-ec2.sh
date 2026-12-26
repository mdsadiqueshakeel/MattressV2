#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="/home/mattress/api-backend"
MIGRATION_SNAPSHOT="/home/mattress/deploy-support/20261226000008_studio.sql"
MIGRATION_PATH="${APP_DIR}/Backend/migrations/20261226000008_studio.sql"
BIN_PATH="${APP_DIR}/Backend/target/release/mattress-backend"
ROLLBACK_BIN="${BIN_PATH}.rollback"
LOCK_PATH="/tmp/mattress-backend-deploy.lock"

if [[ ! "${GITHUB_SHA:-}" =~ ^[0-9a-f]{40}$ ]]; then
  echo "GITHUB_SHA must be a full commit SHA" >&2
  exit 2
fi

exec 9>"${LOCK_PATH}"
if ! flock -n 9; then
  echo "Another backend deployment is already running" >&2
  exit 1
fi

git -C "${APP_DIR}" fetch --no-tags origin main
FETCHED_SHA="$(git -C "${APP_DIR}" rev-parse FETCH_HEAD)"
if [[ "${FETCHED_SHA}" != "${GITHUB_SHA}" ]]; then
  echo "Fetched main (${FETCHED_SHA}) does not match workflow commit (${GITHUB_SHA})" >&2
  exit 1
fi

git -C "${APP_DIR}" reset --hard "${GITHUB_SHA}"

# Keep the exact applied migration bytes so SQLx sees the checksum already stored in PostgreSQL.
if [[ ! -r "${MIGRATION_SNAPSHOT}" ]]; then
  echo "Missing migration checksum snapshot: ${MIGRATION_SNAPSHOT}" >&2
  exit 1
fi
install -m 0644 "${MIGRATION_SNAPSHOT}" "${MIGRATION_PATH}"

source "${HOME}/.cargo/env"
export CARGO_BUILD_JOBS=2

if [[ -x "${BIN_PATH}" ]]; then
  cp -p "${BIN_PATH}" "${ROLLBACK_BIN}"
fi

cd "${APP_DIR}"
cargo build --locked --release --manifest-path Backend/Cargo.toml

if ! sudo -n /usr/bin/systemctl restart mattress-api.service; then
  if [[ -x "${ROLLBACK_BIN}" ]]; then
    cp -p "${ROLLBACK_BIN}" "${BIN_PATH}"
    sudo -n /usr/bin/systemctl restart mattress-api.service || true
  fi
  exit 1
fi

healthy=0
for attempt in $(seq 1 20); do
  if curl --fail --silent --show-error --max-time 5 http://127.0.0.1:8080/health >/dev/null \
    && curl --fail --silent --show-error --max-time 5 http://127.0.0.1:8080/health/db >/dev/null; then
    healthy=1
    break
  fi
  sleep 2
done

if [[ "${healthy}" -ne 1 ]]; then
  echo "New backend failed health checks; restoring the previous binary" >&2
  if [[ -x "${ROLLBACK_BIN}" ]]; then
    cp -p "${ROLLBACK_BIN}" "${BIN_PATH}"
    sudo -n /usr/bin/systemctl restart mattress-api.service || true
  fi
  exit 1
fi

rm -f "${ROLLBACK_BIN}"
echo "Deployed ${GITHUB_SHA} and passed liveness and database readiness checks"
