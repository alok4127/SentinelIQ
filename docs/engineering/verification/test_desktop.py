import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("launcher", Path(__file__).with_name("open-local.py"))
app = importlib.util.module_from_spec(spec)
spec.loader.exec_module(app)


class DesktopStartup(unittest.TestCase):
    def test_wrong_page(self):
        with patch.object(app, "get", side_effect=[b'{"status":"UP"}', b'Other app']):
            self.assertFalse(app.ready(8080))

    def test_unready(self):
        with patch.object(app, "get", return_value=b'{"status":"DOWN"}'):
            self.assertFalse(app.ready(8080))

    def test_existing(self):
        with (patch.object(app.socket, "create_connection"),
              patch.object(app, "get", side_effect=[b'{"status":"UP"}', b'<title>SentinelIQ | Real-Time']),
              patch.object(app.subprocess, "Popen") as start,
              patch.object(app.webbrowser, "open_new_tab") as browser):
            self.assertEqual(app.main(), 0)
            browser.assert_called_once()
            start.assert_not_called()

    def test_cold_start(self):
        with (patch.object(app.socket, "create_connection", side_effect=ConnectionRefusedError),
              patch.object(app.subprocess, "call", return_value=0),
              patch.object(app.subprocess, "Popen") as start,
              patch.object(app.time, "sleep") as sleep,
              patch.object(app, "ready", side_effect=[False, False, True]),
              patch.object(app.webbrowser, "open_new_tab") as browser):
            start.return_value.poll.return_value = None
            start.return_value.wait.return_value = 0
            self.assertEqual(app.main(), 0)
            self.assertEqual(sleep.call_count, 2)
            browser.assert_called_once()

    def test_storage_failure(self):
        with (patch.object(app.socket, "create_connection", side_effect=ConnectionRefusedError),
              patch.object(app.subprocess, "call", return_value=1),
              patch.object(app.subprocess, "Popen") as start,
              self.assertRaises(SystemExit)):
            try:
                app.main()
            finally:
                start.assert_not_called()


if __name__ == "__main__":
    unittest.main()
