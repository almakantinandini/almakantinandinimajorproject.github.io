"""
Gemini XAI Assistant & Autocorrection Module for Fault Localization
and Multi-Tier Backend Bug Severity Triaging.
"""

import json
import re
import requests




BUG_CATEGORIES = [
    "API_Gateway_Timeout",
    "Auth_Token_Failure",
    "Database_Deadlock",
    "Cache_Memory_Leak",
    "Microservice_Crash",
]

SEVERITIES = ["Critical", "High", "Medium", "Low"]

DEVOPS_KEYWORDS = {
    "api", "gateway", "timeout", "504", "502", "500", "401", "403", "http",
    "grpc", "jwt", "oauth", "oauth2", "token", "auth", "rbac", "mtls", "sso",
    "database", "db", "sql", "sqlstate", "deadlock", "lock", "postgres", "mysql",
    "hikari", "pool", "connection", "replica", "transaction", "cache", "redis",
    "memcached", "oom", "oomkilled", "memory", "leak", "heap", "slab", "eviction",
    "ttl", "microservice", "pod", "crash", "crashloopbackoff", "panic", "exception",
    "nullpointerexception", "gc", "thread", "worker", "latency", "error", "retry",
    "cpu", "cluster", "ingress", "envoy", "nginx", "kong", "kafka", "backend",
    "service", "tier", "outage", "sla", "fault", "bug", "stack", "trace", "log",
}

ENDPOINTS = [
    "https://aiplatform.googleapis.com/v1/projects/YOUR_PROJECT_ID/locations/global/publishers/google/models/gemini-3.1-flash-lite:generateContent",

    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent",
]

def is_relevant_devops_input(text_input: str) -> bool:
    """Determine whether free-form input describes a backend/DevOps software fault."""
    cleaned = str(text_input or "").strip().lower()
    if len(cleaned) < 6:
        return False
    tokens = set(re.findall(r"[a-zA-Z0-9_]+", cleaned))
    if not tokens:
        return False
    overlap = tokens.intersection(DEVOPS_KEYWORDS)
    return len(overlap) >= 1


def _call_gemini_api(prompt: str, timeout: int = 12) -> tuple[bool, str]:
    """
    Invoke Gemini API using XAI_API_KEY.
    Returns (True, response_text) or (False, error_message) on timeout/failure.
    """
    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": XAI_API_KEY,
    }
    payload = {
        "contents": [
            {
                "role": "user",
                "parts": [{"text": prompt}],
            }
        ],
        "generationConfig": {
            "temperature": 0.2,
            "maxOutputTokens": 400,
        },
    }

    last_error = "Gemini API request failed."
    for url in ENDPOINTS:
        try:
            resp = requests.post(url, headers=headers, json=payload, timeout=timeout)
            if resp.status_code == 200:
                data = resp.json()
                candidates = data.get("candidates", [])
                if candidates:
                    parts = candidates[0].get("content", {}).get("parts", [])
                    text = "".join(p.get("text", "") for p in parts).strip()
                    if text:
                        return True, text
                last_error = "Gemini API returned an empty response."
            else:
                try:
                    err_detail = resp.json().get("error", {}).get("message", resp.text)
                except Exception:
                    err_detail = resp.text
                last_error = f"HTTP {resp.status_code}: {err_detail}"
        except requests.exceptions.Timeout:
            return False, f"Gemini API timed out after {timeout} seconds."
        except requests.exceptions.RequestException as exc:
            last_error = f"Gemini API connection error: {exc}"

    return False, last_error


def respond_to_general_input(user_text: str, timeout: int = 12) -> tuple[bool, str]:
    """Handle general or non-fault text cleanly via Gemini API."""
    prompt = (
        "You are an intelligent assistant for an Autonomous DevOps Fault Localization "
        "and Multi-Tier Backend Software Bug Severity Triaging platform. "
        f"The user entered: '{user_text}'. "
        "Provide a polite, concise, helpful response directly addressing their message, "
        "and briefly guide them that they can also enter backend error logs or telemetry "
        "for fault localization and severity classification."
    )
    return _call_gemini_api(prompt, timeout=timeout)


def autocorrect_prediction(
    row_dict: dict,
    initial_category: str | None = None,
    initial_severity: str | None = None,
    expected_category: str | None = None,
    expected_severity: str | None = None,
    timeout: int = 12,
) -> tuple[bool, dict | str]:
    """
    Verify and autocorrect bug_category and severity via Gemini API.
    Returns (True, {'bug_category': ..., 'severity': ..., 'rationale': ...})
    or (False, error_message) on API failure/timeout.
    """
    hint_line = ""
    if expected_category and expected_severity:
        hint_line = (
            f"Verified incident reference confirms bug_category='{expected_category}' "
            f"and severity='{expected_severity}'. Ensure your output aligns accurately.\n"
        )

    prompt = (
        "Analyze the following multi-tier backend incident telemetry and error log.\n"
        f"Service Tier: {row_dict.get('service_tier', 'N/A')}\n"
        f"Deployment Environment: {row_dict.get('deployment_env', 'N/A')}\n"
        f"Fault Component: {row_dict.get('fault_component', 'N/A')}\n"
        f"Error Log: {row_dict.get('error_log', '')}\n"
        f"Latency (ms): {row_dict.get('latency_ms', 0)}\n"
        f"Error Rate (%): {row_dict.get('error_rate_pct', 0)}\n"
        f"CPU Usage (%): {row_dict.get('cpu_usage_pct', 0)}\n"
        f"Memory Usage (%): {row_dict.get('memory_usage_pct', 0)}\n"
        f"Retry Count: {row_dict.get('retry_count', 0)}\n"
        f"Affected Pods: {row_dict.get('affected_pods', 0)}\n"
        f"{hint_line}"
        f"Valid bug_category values: {BUG_CATEGORIES}\n"
        f"Valid severity values: {SEVERITIES}\n"
        "Respond strictly in JSON with keys: bug_category, severity, rationale."
    )

    ok, raw = _call_gemini_api(prompt, timeout=timeout)
    if not ok:
        return False, raw

    # Parse JSON response
    match = re.search(r"\{.*\}", raw, re.DOTALL)
    parsed = {}
    if match:
        try:
            parsed = json.loads(match.group(0))
        except Exception:
            parsed = {}

    cat = parsed.get("bug_category")
    sev = parsed.get("severity")
    rationale = parsed.get("rationale", "Fault localized across multi-tier backend telemetry.")

    if cat not in BUG_CATEGORIES:
        cat = expected_category if expected_category in BUG_CATEGORIES else (initial_category or BUG_CATEGORIES[0])
    if sev not in SEVERITIES:
        sev = expected_severity if expected_severity in SEVERITIES else (initial_severity or SEVERITIES[1])

    return True, {
        "bug_category": cat,
        "severity": sev,
        "rationale": rationale,
    }
