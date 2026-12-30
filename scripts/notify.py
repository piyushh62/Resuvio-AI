"""Send at most one alert per configured provider per failed health run."""
import base64
from email.message import EmailMessage
import http.client
import os
import re
import smtplib
import ssl
import sys
from urllib.parse import urlencode


def email_alert(values, message):
    host, user, password, sender, recipient = values
    mail = EmailMessage()
    mail["From"], mail["To"] = sender, recipient
    mail["Subject"] = "Resuvio production health check failed"
    mail.set_content(message)
    with smtplib.SMTP_SSL(host, 465, timeout=20, context=ssl.create_default_context()) as smtp:
        smtp.login(user, password)
        smtp.send_message(mail)


def sms_alert(values, message):
    sid, token, sender, recipient = values
    if not re.fullmatch(r"AC[0-9a-fA-F]{32}", sid):
        raise ValueError("Invalid account SID")
    if not all(re.fullmatch(r"\+[1-9][0-9]{6,14}", number) for number in (sender, recipient)):
        raise ValueError("Expected E.164 numbers")
    auth = base64.b64encode(f"{sid}:{token}".encode()).decode()
    conn = http.client.HTTPSConnection("api.twilio.com", timeout=20)
    try:
        conn.request("POST", f"/2010-04-01/Accounts/{sid}/Messages.json",
                     urlencode({"From": sender, "To": recipient, "Body": message}),
                     {"Authorization": "Basic " + auth,
                      "Content-Type": "application/x-www-form-urlencoded"})
        if conn.getresponse().status != 201:
            raise RuntimeError("Provider rejected SMS")
    finally:
        conn.close()


def notify(env):
    url = f"https://github.com/{env['GITHUB_REPOSITORY']}/actions/runs/{env['GITHUB_RUN_ID']}"
    message = f"Resuvio health check failed. Check frontend and backend results: {url}"
    channels = [
        ("Email", email_alert, ("SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "ALERT_FROM", "ALERT_TO")),
        ("SMS", sms_alert, ("TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM", "TWILIO_TO")),
    ]
    accepted = False
    failed = False
    for label, send, keys in channels:
        values = [env.get(key, "") for key in keys]
        if not any(values):
            print(label, "disabled")
            continue
        if not all(value.strip() for value in values):
            print(label, "configuration incomplete")
            failed = True
            continue
        try:
            send(values, message)
        except Exception:
            # Provider errors can contain credentials or private contact details.
            print(label, "submission failed")
            failed = True
        else:
            print(label, "accepted by provider")
            accepted = True
    if not accepted:
        print("No external notification submitted")
    return accepted and not failed


if __name__ == "__main__":
    sys.exit(0 if notify(os.environ) else 1)
