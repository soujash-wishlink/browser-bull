import io
import os
import struct
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "helper"))
import browser_bull_helper as helper
import install


class HelperTest(unittest.TestCase):
    def test_accepts_web_addresses(self):
        url = "https://www.youtube.com/watch?v=abc&t=1"
        self.assertEqual(helper.check_url(url), url)

    def test_refuses_everything_else(self):
        for value in (None, 5, "", "--exec=id", "file:///etc/passwd", "javascript:1", "https://",
                      "https://a.com/ --exec id", "https://a.com/\n", "https://u:p@a.com/",
                      "https://a.com/" + "x" * 2048):
            with self.assertRaises(ValueError, msg=repr(value)):
                helper.check_url(value)

    def test_the_address_comes_after_the_end_of_options(self):
        config = {"yt_dlp": "/bin/yt-dlp", "folder": "/tmp"}
        command = helper.lookup_command(config, "https://a.com/")
        self.assertEqual(command[-2:], ["--", "https://a.com/"])
        self.assertIn("--ignore-config", command)

    def test_limits_the_quality(self):
        config = {"yt_dlp": "/bin/yt-dlp", "folder": "/tmp"}
        for limit, start in ((None, "vcodec:h264"), (720, "res:720,vcodec:h264"), (2160, "res:2160,vcodec,")):
            command = helper.save_command(config, "/tmp/video.json", limit)
            order = command[command.index("--format-sort") + 1]
            self.assertTrue(order.startswith(start), order)

    def test_saves_only_the_sound(self):
        config = {"yt_dlp": "/bin/yt-dlp", "folder": "/tmp"}
        command = helper.save_command(config, "/tmp/video.json", helper.SOUND)
        self.assertIn("--extract-audio", command)
        self.assertNotIn("--remux-video", command)

    def test_names_each_quality(self):
        names = [helper.quality_name({"side": side, "sound": False}) for side in (4320, 2160, 1080, 0)]
        self.assertEqual(names, [" 8K", " 4K", " 1080p", ""])
        self.assertEqual(helper.quality_name({"side": 480, "sound": True}), "")

    def test_reads_sizes(self):
        self.assertEqual(helper.parse_size("SIZE 1920 1080 5000 NA NA NA"), (1080, 5000, True))
        self.assertEqual(helper.parse_size("SIZE 720 1280 NA 4000 NA NA"), (720, 4000, False))
        self.assertEqual(helper.parse_size("SIZE 640 360 NA NA 800.0 10"), (360, 1_000_000, False))
        self.assertEqual(helper.parse_size("SIZE 1920 800 5000 NA NA NA"), (1080, 5000, True))
        self.assertEqual(helper.parse_size("SIZE 7680 3200 5000 NA NA NA"), (4320, 5000, True))
        self.assertEqual(helper.parse_size("SIZE NA NA NA NA NA NA"), (0, None, False))

    def test_reads_yt_dlp_output(self):
        self.assertEqual(helper.parse_line("PROGRESS avc1.64  45.2%"), {"percent": 45.2, "part": "video"})
        self.assertEqual(helper.parse_line("PROGRESS none 100.0%"), {"percent": 100.0, "part": "sound"})
        self.assertEqual(helper.parse_line("FILE /Users/me/Downloads/a b.mp4"), {"path": "/Users/me/Downloads/a b.mp4"})
        self.assertEqual(helper.parse_line("ERROR: Unsupported URL"), {"error": "Unsupported URL"})
        self.assertIsNone(helper.parse_line("WARNING: x"))

    def test_shows_only_the_last_saved_video(self):
        with tempfile.TemporaryDirectory() as folder:
            record = os.path.join(folder, "saved.json")
            path = os.path.join(folder, "a.mp4")
            with self.assertRaises(ValueError):
                helper.find_saved("x", record)
            open(path, "w").close()
            message = helper.remember(path, record)
            self.assertEqual(message["file"], "a.mp4")
            self.assertEqual(helper.find_saved(message["id"], record), path)
            for value in (path, "/etc/passwd", "", None, 1):
                with self.assertRaises(ValueError):
                    helper.find_saved(value, record)
            os.remove(path)
            with self.assertRaises(ValueError):
                helper.find_saved(message["id"], record)

    def test_refuses_a_long_message(self):
        with self.assertRaises(ValueError):
            helper.read_message(io.BytesIO(struct.pack("=I", 100_000)))

    def test_extension_id(self):
        # The id that Chrome gives an extension in this folder.
        self.assertEqual(install.extension_id("/tmp/browser-bull"), EXPECTED)


EXPECTED = "mglmjhaknofaoinkbjlapbhklblolnoc"

if __name__ == "__main__":
    unittest.main()
