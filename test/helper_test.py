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

    def test_a_title_becomes_a_safe_file_name(self):
        self.assertEqual(helper.safe_name("../../My: clip\n/x\u202e"), "My clip x")
        self.assertEqual(helper.safe_name(" . / "), "Video")
        self.assertLessEqual(len(helper.safe_name("\u0939" * 400).encode()), 150)
        with self.assertRaises(ValueError):
            helper.safe_name(None)

    def test_a_recording_never_replaces_a_file(self):
        with tempfile.TemporaryDirectory() as folder:
            first = helper.free_path(folder, "Clip")
            open(first, "w").close()
            second = helper.free_path(folder, "Clip")
        self.assertEqual(os.path.basename(first), "Clip.mp4")
        self.assertEqual(os.path.basename(second), "Clip (2).mp4")

    def test_checks_the_end_of_a_recording(self):
        good = {"speed": 1.5, "starts": [0, 4.5]}
        self.assertEqual(helper.check_finish(good, 2), (1.5, [0, 4.5]))
        for value, parts in ((None, 0), (good, 1), ({"speed": 32, "starts": []}, 0),
                             ({"speed": 2, "starts": [3, 1]}, 2), ({"speed": 2, "starts": [-1]}, 1),
                             ({"speed": 2, "starts": ["0"]}, 1), ({"speed": True, "starts": []}, 0),
                             ({"speed": 2, "starts": [float("nan")]}, 1)):
            with self.assertRaises(ValueError, msg=repr(value)):
                helper.check_finish(value, parts)

    def test_each_part_of_the_sound_keeps_its_time(self):
        text = helper.sound_list(2, [(0, 0.5), (2, 4.5)])
        self.assertEqual(text.splitlines(), [
            "ffconcat version 1.0",
            "file audio-0.mkv", "outpoint 2.000000", "duration 2.000000",
            "file audio-2.mkv",
        ])


EXPECTED = "mglmjhaknofaoinkbjlapbhklblolnoc"

if __name__ == "__main__":
    unittest.main()
