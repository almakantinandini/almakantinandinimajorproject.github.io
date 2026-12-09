"""
SMTP Email & 6-Digit Numerical OTP Delivery Module.

Configure SMTP_EMAIL and SMTP_PASSWORD below (or via environment variables)
with your SMTP credentials (for Gmail, use a 16-character App Password).
"""

import os
import secrets
import smtplib
from email.message import EmailMessage


SMTP_HOST = os.environ.get("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.environ.get("SMTP_PORT", 587))
SMTP_EMAIL = os.environ.get("SMTP_EMAIL", "")
SMTP_PASSWORD = os.environ.get("SMTP_PASSWORD", "")


def generate_otp(recipient_email: str, purpose: str = "Verification") -> str:
    """Generate a 6-digit numerical OTP and print it to CMD."""
    otp = f"{secrets.randbelow(900000) + 100000}"
    print(f"[OTP - {purpose}] Email: {recipient_email} | 6-Digit OTP: {otp}", flush=True)
    return otp


def send_otp_email(recipient_email: str, otp: str, purpose: str = "Account Verification") -> tuple[bool, str]:
    """
    Send the 6-digit numerical OTP to recipient_email via SMTP.
    Returns (True, info_message) or (False, error_message).
    """
    sender = SMTP_EMAIL.strip()
    secret = SMTP_PASSWORD.strip()
    if not sender or not secret:
        return (
            False,
            "SMTP_EMAIL and SMTP_PASSWORD are not configured yet in smtp_otp.py. "
            "Use the 6-digit OTP printed in CMD or configure your SMTP credentials.",
        )

    msg = EmailMessage()
    msg["Subject"] = f"DevOps Fault Localization Platform - {purpose} OTP"
    msg["From"] = sender
    msg["To"] = recipient_email
    msg.set_content(
        f"Hello,\n\n"
        f"Your 6-digit verification OTP for {purpose} is:\n\n"
        f"    {otp}\n\n"
        f"This OTP is valid for 5 minutes.\n"
        f"Autonomous DevOps Fault Localization & Bug Severity Triaging Platform"
    )

    try:
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=15) as server:
            server.ehlo()
            server.starttls()
            server.ehlo()
            server.login(sender, secret)
            server.send_message(msg)
        return True, f"6-digit OTP sent to {recipient_email}."
    except Exception as exc:
        return False, f"SMTP Email Error: {exc}"
