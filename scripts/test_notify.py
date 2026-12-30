from contextlib import redirect_stdout
from io import StringIO
from unittest import TestCase
from unittest.mock import patch
from urllib.parse import parse_qs

from notify import notify

BASE = dict(GITHUB_REPOSITORY="owner/project", GITHUB_RUN_ID="456")
EMAIL = dict(SMTP_HOST="mail.example.test", SMTP_USER="test", SMTP_PASSWORD="fixture",
             ALERT_FROM="from@example.test", ALERT_TO="to@example.test")
SMS = dict(TWILIO_ACCOUNT_SID="AC" + "0" * 32, TWILIO_AUTH_TOKEN="fixture",
           TWILIO_FROM="+12025550100", TWILIO_TO="+12025550101")


class NotificationTests(TestCase):
    def test_no_channels(self):
        self.assertFalse(notify(BASE))

    @patch("notify.email_alert")
    def test_partial_settings(self, email):
        self.assertFalse(notify(dict(BASE, SMTP_HOST="mail.example.test")))
        email.assert_not_called()

    @patch("notify.smtplib.SMTP_SSL")
    def test_email_only(self, smtp):
        self.assertTrue(notify({**BASE, **EMAIL}))
        client = smtp.return_value.__enter__.return_value
        mail = client.send_message.call_args.args[0]
        self.assertEqual(mail["To"], EMAIL["ALERT_TO"])
        self.assertIn("https://github.com/owner/project/actions/runs/456", mail.get_content())

    @patch("notify.http.client.HTTPSConnection")
    @patch("notify.email_alert", side_effect=RuntimeError("private diagnostic"))
    def test_sms_still_attempted_after_email_failure(self, email, https):
        conn = https.return_value
        conn.getresponse.return_value.status = 201
        output = StringIO()
        with redirect_stdout(output):
            self.assertFalse(notify({**BASE, **EMAIL, **SMS}))
        self.assertNotIn("private diagnostic", output.getvalue())
        self.assertIn("SMS accepted", output.getvalue())
        conn.request.assert_called_once()
        body = parse_qs(conn.request.call_args.args[2])
        self.assertEqual(body["To"], [SMS["TWILIO_TO"]])
        self.assertNotIn("fixture", body["Body"][0])

    @patch("notify.http.client.HTTPSConnection")
    def test_rejected_sms(self, https):
        https.return_value.getresponse.return_value.status = 403
        self.assertFalse(notify({**BASE, **SMS}))
