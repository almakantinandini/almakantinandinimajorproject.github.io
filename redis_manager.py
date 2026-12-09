"""
Unified Redis Database Manager for Autonomous DevOps Fault Localization
and Multi-Tier Backend Software Bug Severity Triaging.

Uses redis-py (Redis server on localhost:6379) for hash/key-value persistence
across users, user_emails, datasets, features, models, metrics, predictions,
and ground_truth, with automatic local disk mirror fallback if offline.
"""

import hashlib
import io
import json
import os
import time
from datetime import datetime

import joblib
import redis


REDIS_HOST = os.environ.get("REDIS_HOST", "127.0.0.1")
REDIS_PORT = int(os.environ.get("REDIS_PORT", 6379))
REDIS_DB = int(os.environ.get("REDIS_DB", 0))
FALLBACK_DIR = "devops_redis_store"

NAMESPACES = [
    "users",
    "otps",
    "datasets",
    "features",
    "models",
    "metrics",
    "predictions",
    "ground_truth",
]


def _get_redis_client() -> redis.Redis | None:
    """Return a live Redis client if reachable, else None."""
    try:
        client = redis.Redis(
            host=REDIS_HOST,
            port=REDIS_PORT,
            db=REDIS_DB,
            decode_responses=False,
            socket_connect_timeout=1.0,
            socket_timeout=2.0,
        )
        client.ping()
        return client
    except Exception:
        return None


def get_connection_mode() -> str:
    """Report whether live Redis server or local mirror store is active."""
    client = _get_redis_client()
    if client is not None:
        return f"Redis Live ({REDIS_HOST}:{REDIS_PORT})"
    return "Redis Store (Local Mirror)"


def _ns_dir(namespace: str) -> str:
    path = os.path.join(FALLBACK_DIR, namespace)
    os.makedirs(path, exist_ok=True)
    return path


def _safe_filename(key: str) -> str:
    return key.replace(":", "_").replace("/", "_").replace("@", "_at_")


def hash_password(password: str) -> str:
    return hashlib.sha256(password.encode("utf-8")).hexdigest()


def _find_user_by_identifier(identifier: str) -> tuple[str | None, dict | None]:
    """Resolve a user record from Redis (by username or work email)."""
    ident = identifier.strip()
    ident_lower = ident.lower()
    client = _get_redis_client()

    # 1. Try email index in Redis
    if "@" in ident_lower:
        if client is not None:
            uname_bytes = client.hget("devops:user_emails", f"email:{ident_lower}")
            if uname_bytes:
                uname = uname_bytes.decode("utf-8")
                raw = client.hget("devops:users", f"user:{uname}")
                if raw:
                    return f"user:{uname}", json.loads(raw.decode("utf-8"))

        # Check local email index or scan local users mirror
        email_idx_path = os.path.join(_ns_dir("user_emails"), f"{_safe_filename(f'email:{ident_lower}')}.txt")
        if os.path.exists(email_idx_path):
            with open(email_idx_path, "r", encoding="utf-8") as ef:
                uname = ef.read().strip()
            ufpath = os.path.join(_ns_dir("users"), f"{_safe_filename(f'user:{uname}')}.json")
            if os.path.exists(ufpath):
                with open(ufpath, "r", encoding="utf-8") as uf:
                    return f"user:{uname}", json.load(uf)

        users_dir = _ns_dir("users")
        for fn in os.listdir(users_dir):
            if fn.endswith(".json"):
                with open(os.path.join(users_dir, fn), "r", encoding="utf-8") as uf:
                    rec = json.load(uf)
                if rec.get("email", "").strip().lower() == ident_lower:
                    return f"user:{rec['username']}", rec

    # 2. Direct username lookup
    field_key = f"user:{ident}"
    raw = None
    if client is not None:
        raw = client.hget("devops:users", field_key)
    if raw is None:
        fpath = os.path.join(_ns_dir("users"), f"{_safe_filename(field_key)}.json")
        if os.path.exists(fpath):
            with open(fpath, "rb") as f:
                raw = f.read()
    if raw is not None:
        return field_key, json.loads(raw.decode("utf-8"))

    return None, None


def _save_user_record(field_key: str, record: dict, old_email: str = "") -> None:
    payload = json.dumps(record).encode("utf-8")
    email_lower = record.get("email", "").strip().lower()
    uname = record["username"]

    client = _get_redis_client()
    if client is not None:
        if old_email and old_email.lower() != email_lower:
            client.hdel("devops:user_emails", f"email:{old_email.lower()}")
        client.hset("devops:users", field_key, payload)
        if email_lower:
            client.hset("devops:user_emails", f"email:{email_lower}", uname.encode("utf-8"))

    if old_email and old_email.lower() != email_lower:
        old_idx = os.path.join(_ns_dir("user_emails"), f"{_safe_filename(f'email:{old_email.lower()}')}.txt")
        if os.path.exists(old_idx):
            os.remove(old_idx)

    fpath = os.path.join(_ns_dir("users"), f"{_safe_filename(field_key)}.json")
    with open(fpath, "wb") as f:
        f.write(payload)

    if email_lower:
        email_idx_path = os.path.join(_ns_dir("user_emails"), f"{_safe_filename(f'email:{email_lower}')}.txt")
        with open(email_idx_path, "w", encoding="utf-8") as ef:
            ef.write(uname)


def check_registration_available(username: str, email: str) -> tuple[bool, str]:
    """Verify username and Work Email are not already registered in Redis."""
    existing_key, _ = _find_user_by_identifier(username.strip())
    if existing_key is not None:
        return False, f"Account '{username.strip()}' already exists in Redis!"
    existing_mail_key, _ = _find_user_by_identifier(email.strip().lower())
    if existing_mail_key is not None:
        return False, f"Work Email '{email.strip().lower()}' is already registered in Redis!"
    return True, "Available"


def check_email_role_exists(email: str, role: str) -> tuple[bool, dict | str]:
    """Verify that an account exists in Redis for the given Work Email and role."""
    _, record = _find_user_by_identifier(email.strip().lower())
    if record is None:
        return False, f"No account found for Work Email '{email.strip().lower()}' in Redis!"
    if record.get("role") != role:
        return False, f"This email is registered as '{record.get('role')}', not '{role}'!"
    return True, record


def store_otp(email: str, otp: str, purpose: str, ttl_seconds: int = 300) -> None:
    """Persist a 6-digit OTP with expiration timestamp in Redis."""
    clean_email = email.strip().lower()
    otp_key = f"otp:{purpose}:{clean_email}"
    data = {
        "otp": str(otp).strip(),
        "email": clean_email,
        "purpose": purpose,
        "expires_at": time.time() + ttl_seconds,
    }
    payload = json.dumps(data).encode("utf-8")

    client = _get_redis_client()
    if client is not None:
        client.hset("devops:otps", otp_key, payload)

    fpath = os.path.join(_ns_dir("otps"), f"{_safe_filename(otp_key)}.json")
    with open(fpath, "wb") as f:
        f.write(payload)


def verify_otp(email: str, entered_otp: str, purpose: str, consume: bool = True) -> tuple[bool, str]:
    """Validate entered 6-digit OTP against Redis and optionally consume it."""
    clean_email = email.strip().lower()
    otp_key = f"otp:{purpose}:{clean_email}"
    raw = None

    client = _get_redis_client()
    if client is not None:
        raw = client.hget("devops:otps", otp_key)

    fpath = os.path.join(_ns_dir("otps"), f"{_safe_filename(otp_key)}.json")
    if raw is None and os.path.exists(fpath):
        with open(fpath, "rb") as f:
            raw = f.read()

    if raw is None:
        return False, "No active OTP found. Please request a new OTP."

    record = json.loads(raw.decode("utf-8"))
    if time.time() > float(record.get("expires_at", 0)):
        return False, "OTP has expired. Please request a new OTP."

    if str(record.get("otp", "")).strip() != str(entered_otp).strip():
        return False, "Incorrect 6-digit OTP. Please try again."

    if consume:
        if client is not None:
            client.hdel("devops:otps", otp_key)
        if os.path.exists(fpath):
            os.remove(fpath)

    return True, "OTP verified successfully."


def reset_password_by_email(email: str, role: str, new_password: str) -> tuple[bool, str]:
    """Update a user's password in Redis after Forgot Password OTP confirmation."""
    ok, result = check_email_role_exists(email, role)
    if not ok:
        return False, str(result)

    record = dict(result)
    field_key = f"user:{record['username']}"
    record["password"] = hash_password(new_password.strip())
    record["updated_at"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    _save_user_record(field_key, record, old_email=record.get("email", ""))
    return True, f"Password reset successful for {record['email']} in Redis."


def register_user(user_record: dict) -> tuple[bool, str]:
    """Store a new DevOps Lead or Triage Engineer account in Redis."""
    username = user_record["username"].strip()
    email = user_record["email"].strip().lower()
    field_key = f"user:{username}"

    existing_key, _ = _find_user_by_identifier(username)
    if existing_key is not None:
        return False, f"Account '{username}' already exists in Redis!"

    existing_mail_key, _ = _find_user_by_identifier(email)
    if existing_mail_key is not None:
        return False, f"Work Email '{email}' is already registered in Redis!"

    record = dict(user_record)
    record["username"] = username
    record["email"] = email
    record["password"] = hash_password(record["password"])
    record["created_at"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    _save_user_record(field_key, record)
    return True, "Account registered successfully in Redis."


def authenticate_user(
    identifier: str,
    password: str,
    role: str,
    service_tier: str = "",
    environment: str = "",
) -> tuple[bool, dict | str]:
    """Verify DevOps Lead or Triage Engineer credentials by Work Email or Username from Redis."""
    field_key, record = _find_user_by_identifier(identifier)
    if record is None or field_key is None:
        return False, "Account not found in Redis! Check your Work Email or Username."

    hashed = hash_password(password)
    if record.get("password") != hashed:
        return False, "Invalid password!"
    if record.get("role") != role:
        return False, f"Account is registered as '{record.get('role')}', not '{role}'!"
    if service_tier and record.get("service_tier") and record["service_tier"] != service_tier:
        return False, f"Service Tier mismatch (expected {record['service_tier']})!"
    if environment and record.get("environment") and record["environment"] != environment:
        return False, f"Environment mismatch (expected {record['environment']})!"
    return True, record


def update_user_mail_password(
    current_identifier: str,
    current_password: str,
    role: str,
    new_email: str = "",
    new_password: str = "",
) -> tuple[bool, str]:
    """Modify registered Work Email and/or Password in Redis after credential verification."""
    ok, result = authenticate_user(current_identifier, current_password, role)
    if not ok:
        return False, str(result)

    record = dict(result)
    field_key = f"user:{record['username']}"
    old_email = record.get("email", "")

    clean_new_email = new_email.strip().lower()
    clean_new_pw = new_password.strip()

    if not clean_new_email and not clean_new_pw:
        return False, "Enter a new Work Email or a new Password to update."

    if clean_new_email and clean_new_email != old_email.lower():
        conflict_key, _ = _find_user_by_identifier(clean_new_email)
        if conflict_key is not None and conflict_key != field_key:
            return False, f"Work Email '{clean_new_email}' is already linked to another account!"
        record["email"] = clean_new_email

    if clean_new_pw:
        record["password"] = hash_password(clean_new_pw)

    record["updated_at"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    _save_user_record(field_key, record, old_email=old_email)
    return True, "Work Email / Password updated successfully in Redis."


def save_object(namespace: str, key: str, obj) -> None:
    """Serialize and store any Python object (DataFrame, array, model, dict) in Redis."""
    buf = io.BytesIO()
    joblib.dump(obj, buf, compress=3)
    payload = buf.getvalue()

    client = _get_redis_client()
    if client is not None:
        client.hset(f"devops:{namespace}", key, payload)

    fpath = os.path.join(_ns_dir(namespace), f"{_safe_filename(key)}.pkl")
    with open(fpath, "wb") as f:
        f.write(payload)


def load_object(namespace: str, key: str):
    """Load a serialized Python object from Redis; returns None if absent."""
    raw = None
    client = _get_redis_client()
    if client is not None:
        raw = client.hget(f"devops:{namespace}", key)

    if raw is None:
        fpath = os.path.join(_ns_dir(namespace), f"{_safe_filename(key)}.pkl")
        if os.path.exists(fpath):
            with open(fpath, "rb") as f:
                raw = f.read()

    if raw is None:
        return None
    return joblib.load(io.BytesIO(raw))


def save_json(namespace: str, key: str, data: dict | list) -> None:
    payload = json.dumps(data).encode("utf-8")
    client = _get_redis_client()
    if client is not None:
        client.hset(f"devops:{namespace}", key, payload)

    fpath = os.path.join(_ns_dir(namespace), f"{_safe_filename(key)}.json")
    with open(fpath, "wb") as f:
        f.write(payload)


def load_json(namespace: str, key: str):
    raw = None
    client = _get_redis_client()
    if client is not None:
        raw = client.hget(f"devops:{namespace}", key)

    if raw is None:
        fpath = os.path.join(_ns_dir(namespace), f"{_safe_filename(key)}.json")
        if os.path.exists(fpath):
            with open(fpath, "rb") as f:
                raw = f.read()

    if raw is None:
        return None
    return json.loads(raw.decode("utf-8"))


def append_prediction_log(entry: dict) -> None:
    """Append a prediction audit event into Redis predictions hash."""
    log_key = f"pred_{datetime.now().strftime('%Y%m%d_%H%M%S_%f')}"
    save_json("predictions", log_key, entry)


def get_redis_stats() -> dict:
    """Return record counts per Redis namespace for dashboard monitoring."""
    stats = {}
    client = _get_redis_client()
    for ns in NAMESPACES:
        count = 0
        if client is not None:
            try:
                count = int(client.hlen(f"devops:{ns}"))
            except Exception:
                count = 0
        if count == 0:
            ns_path = os.path.join(FALLBACK_DIR, ns)
            if os.path.exists(ns_path):
                count = len(os.listdir(ns_path))
        stats[ns] = count
    return stats
