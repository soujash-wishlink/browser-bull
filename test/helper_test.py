import datetime
import io
import os
import struct
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "helper"))
import browser_bull_helper as helper
import install
import parts


class HelperTest(unittest.TestCase):
    def test_accepts_web_addresses(self):
        url = "https://www.youtube.com/watch?v=abc&t=1"
        self.assertEqual(helper.check_url(url), url)

    def test_refuses_everything_else(self):
        for value in (None, 5, "", "--exec=id", "file:///etc/passwd", "javascript:1", "https://",
                      "https://a.com/ --exec id", "https://a.com/\n", "https://u:p@a.com/",
                      "https://a.com/" + "x" * 4096):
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

    def test_shows_only_the_last_saved_videos(self):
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
            for _ in range(helper.MAX_SAVED - 1):
                helper.remember(path, record)
            self.assertEqual(helper.find_saved(message["id"], record), path)
            os.remove(path)
            with self.assertRaises(ValueError):
                helper.find_saved(message["id"], record)
            open(path, "w").close()
            helper.remember(path, record)
            with self.assertRaises(ValueError):  # Too old.
                helper.find_saved(message["id"], record)

    def test_refuses_a_long_message(self):
        with self.assertRaises(ValueError):
            helper.read_message(io.BytesIO(struct.pack("=I", 100_000)))

    def test_extension_id(self):
        # The id that Chrome gives an extension in this folder.
        self.assertEqual(install.extension_id("/tmp/browser-bull"), EXPECTED)

    def test_checks_a_video_list(self):
        headers = {"referer": "https://a.com/", "cookie": "a=1; b=x=y", "x-other": "z"}
        stream = {"url": "https://cdn.a.com/v.m3u8", "headers": headers}
        url, known, cookies = helper.check_stream(stream)
        self.assertEqual(known, {"Referer": "https://a.com/"})
        lines = helper.cookie_file(url, cookies).splitlines()
        self.assertEqual(lines[1], "cdn.a.com\tFALSE\t/\tTRUE\t0\ta\t1")
        self.assertTrue(lines[2].endswith("\tb\tx=y"))
        for value in (None, {"url": "https://a.com/"}, {"url": "file:///x", "headers": {}},
                      {"url": "https://a.com/", "headers": {"referer": "a\nCookie: b"}},
                      {"url": "https://a.com/", "headers": {"cookie": 5}}):
            with self.assertRaises(ValueError, msg=repr(value)):
                helper.check_stream(value)

    def test_knows_the_age_of_a_version(self):
        today = datetime.date(2026, 12, 30)
        self.assertEqual(helper.days_since("2026.12.12", today), 18)
        self.assertEqual(helper.days_since("2026.12.12.232801", today), 18)
        self.assertEqual(helper.days_since("2027.01.01", today), 0)
        for text in ("", "abc", "2026.13.40", "1.2"):
            self.assertIsNone(helper.days_since(text, today))

    def test_updates_in_the_way_of_the_installation(self):
        with tempfile.TemporaryDirectory() as folder:
            folder = os.path.realpath(folder)
            program = os.path.join(folder, "Cellar", "yt-dlp", "1", "bin", "yt-dlp")
            os.makedirs(os.path.dirname(program))
            open(program, "w").close()
            link = os.path.join(folder, "yt-dlp")
            os.symlink(program, link)
            brew = os.path.join(folder, "bin", "brew")
            self.assertEqual(helper.update_command(link), [brew, "upgrade", "--formula", "yt-dlp"])
            other = os.path.join(folder, "other")
            self.assertEqual(helper.update_command(other), [other, "--ignore-config", "--update"])

    def test_saves_a_part(self):
        self.assertIsNone(helper.check_part({"choice": 0}, 100))
        part = helper.check_part({"choice": 0, "start": 80, "end": 3723}, 5000.5)
        self.assertEqual(helper.part_name(part), " 1.20-1.02.03")
        self.assertEqual(helper.part_name((5, None)), " 0.05-end")
        command = helper.save_command({"yt_dlp": "y", "folder": "/tmp"}, "/tmp/x/v", None, "", part)
        self.assertEqual(command[command.index("--download-sections") + 1], "*80-3723")
        for start, end in ((-1, 5), (5, 5), (9, 5), (200, None), (1, 200), ("1", 5), (1.5, 5), (True, 5)):
            with self.assertRaises(ValueError, msg=repr((start, end))):
                helper.check_part({"start": start, "end": end}, 100)

    def test_the_title_of_a_page_is_not_a_template(self):
        config = {"yt_dlp": "/bin/yt-dlp", "folder": "/tmp", "title": "100% %(url)s"}
        command = helper.save_command(config, "/tmp/x/video.json", None, " 720p")
        name = command[command.index("--output") + 1]
        self.assertEqual(name, "100%% %%(url)s 720p.%(ext)s")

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
        good = {"speed": 1.5, "starts": [0, 4.5], "seconds": 9.5}
        self.assertEqual(helper.check_finish(good, 2), (1.5, [0, 4.5], 9.5))
        bad = [{"speed": 32}, {"speed": True}, {"starts": [3, 1]}, {"starts": [-1, 0]},
               {"starts": ["0", 1]}, {"starts": [0, float("nan")]}, {"starts": [0]},
               {"seconds": 0}, {"seconds": None}, {"seconds": float("nan")}]
        for change in bad:
            with self.assertRaises(ValueError, msg=repr(change)):
                helper.check_finish({**good, **change}, 2)
        with self.assertRaises(ValueError):
            helper.check_finish(None, 0)

    def test_each_part_of_the_sound_keeps_its_time(self):
        text = helper.sound_list(2, [(0, 0.5), (2, 4.5)])
        self.assertEqual(text.splitlines(), [
            "ffconcat version 1.0",
            "file audio-0.mkv", "outpoint 2.000000", "duration 2.000000",
            "file audio-2.mkv",
        ])


def box(kind, *content):
    body = b"".join(content)
    return struct.pack(">I4s", len(body) + 8, kind) + body


def numbers(*values):
    return struct.pack(">{}I".format(len(values)), *values)


def init_part(height, entry=b"avc1"):
    """The header of a video with 1000 ticks for each second."""
    tkhd = box(b"tkhd", numbers(0, 0, 0, 1), bytes(64), numbers(height << 16))
    media = box(
        b"mdia",
        box(b"mdhd", numbers(0, 0, 0, 1000, 0, 0)),
        box(b"hdlr", numbers(0, 0), b"vide", bytes(12)),
        box(b"minf", box(b"stbl", box(b"stsd", numbers(0, 1), box(entry)))),
    )
    trex = box(b"mvex", box(b"trex", numbers(0, 1, 1, 1000, 0, 0)))
    return box(b"ftyp", b"isom") + box(b"moov", box(b"trak", tkhd, media), trex)


def media_part(second, seconds, data):
    traf = box(
        b"traf",
        box(b"tfhd", numbers(0, 1)),
        box(b"tfdt", numbers(0, second * 1000)),
        box(b"trun", numbers(0, seconds)),
    )
    return box(b"moof", traf) + box(b"mdat", data)


class PartsTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.parts = parts.Parts(folder.name)
        self.track = self.parts.track(0)
        self.addCleanup(self.track.file.close)

    def saved(self, seconds):
        runs, _ = self.parts.write(seconds)
        texts = []
        for path, _, _ in runs:
            with open(path, "rb") as file:
                data = file.read()
            texts.append(b"".join(data[a:b] for kind, a, b in parts.boxes(data) if kind == b"mdat"))
        return texts

    def test_puts_repeated_parts_in_order(self):
        self.track.add(0, init_part(720))
        for second, data in ((4, b"C"), (0, b"A"), (2, b"B"), (2, b"b"), (0, b"a")):
            self.track.add(0, media_part(second, 2, data))
        self.assertEqual(self.saved(6), [b"abC"])

    def test_takes_the_best_quality_for_each_time(self):
        self.track.add(0, init_part(1080) + media_part(0, 2, b"A") + media_part(4, 2, b"C"))
        self.track.add(0, init_part(360) + media_part(0, 2, b"a") + media_part(2, 2, b"b"))
        self.assertEqual(self.saved(6), [b"A", b"b", b"C"])

    def test_a_part_can_come_in_pieces_and_with_an_offset(self):
        data = init_part(720) + media_part(10, 2, b"A")
        for i in range(0, len(data), 7):
            self.track.add(-10, data[i:i + 7])
        self.assertEqual(self.track.parts[0][:2], (0, 2))

    def test_refuses_a_video_with_a_missing_part(self):
        self.track.add(0, init_part(720) + media_part(0, 2, b"A") + media_part(4, 2, b"C"))
        for seconds in (6, 60):
            with self.assertRaises(ValueError):
                self.parts.write(seconds)

    def test_refuses_a_protected_video(self):
        with self.assertRaisesRegex(ValueError, "DRM"):
            self.track.add(0, init_part(720, b"encv"))

    def test_refuses_data_that_is_not_mp4(self):
        for data in (b"\x00" * 32, b"\xff" * 32, media_part(0, 2, b"A")):
            with self.assertRaises(ValueError):
                parts.Track(self.track.path + "x").add(0, data)


EXPECTED = "mglmjhaknofaoinkbjlapbhklblolnoc"

if __name__ == "__main__":
    unittest.main()
