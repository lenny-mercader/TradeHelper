"""Transactional e-mail through Brevo's API (free plan: 300 e-mails a day, sender verified once)."""

import httpx

from app.providers.common import ProviderError

URL = "https://api.brevo.com/v3/smtp/email"


def send(api_key: str, sender: str, to: str, subject: str, text: str) -> None:
    try:
        response = httpx.post(
            URL,
            headers={"api-key": api_key, "accept": "application/json"},
            json={
                "sender": {"name": "TradeHelper", "email": sender},
                "to": [{"email": to}],
                "subject": subject,
                "textContent": text,
            },
            timeout=20,
        )
    except httpx.HTTPError as exc:
        raise ProviderError(f"Brevo error ({type(exc).__name__})") from None
    if response.status_code >= 400:
        # Brevo's message ("sender not verified"...), never the key.
        raise ProviderError(f"Brevo HTTP {response.status_code}: {response.text[:200]}")
