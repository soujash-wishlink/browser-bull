#!/usr/bin/python3
"""Downloads one video with yt-dlp for the Enhanced Browser extension.

Chrome starts this program (native messaging) and only for the extension id in
the host file that install.py writes. It accepts these messages:

  {"url": "...", "choose": true}  look up the video on this page, and answer
                                  with {"choices": [{"size", "exact", "side", "sound"}]}
  {"streams": [...], "title": "...", "choose": true}
                                  the same for the video lists that a page loaded, each
                                  with its "url" and the "headers" of the browser
  {"choice": 0}                   save the video with this choice. With "start" and "end"
                                  in seconds, save only this part ("end" can be null)
  {"url": "..."}                  save the best quality without a question
  {"record": "title"}             save a recording of the tab. The parts come after it:
                                  {"begin": true}, {"video": "base64"},
                                  {"audio": {"part": 0, "data": "base64"}} and
                                  {"finish": {"speed", "starts": [seconds], "seconds"}}
  {"collect": "title"}            save the parts that a player loaded. They come after it:
                                  {"part": {"track": 0, "offset": 0, "data": "base64"}},
                                  {"reset": track} and {"finish": {"seconds"}}
  {"age": true}                   answer with {"days"} since the release of this yt-dlp
  {"update": true}                update yt-dlp, and answer with {"updated": true} if
                                  there was a newer version
  {"show": "..."}                 show a saved video in Finder, by the id
                                  that it got

Nothing in a message can become a program option or a shell command. The title of
a recording becomes the name of a new file in Downloads, without unsafe characters.
"""
import base64
import datetime
import json
import os
import queue
import secrets
import shutil
import signal
import struct
import subprocess
import sys
import tempfile
import threading
import unicodedata
from urllib.parse import urlsplit

sys.dont_write_bytecode = True  # Keeps the folder of the helper clean.
from parts import Parts

MAX_MESSAGE_BYTES = 65536
MAX_PART_BYTES = 32 * 1024 * 1024  # For one part of a recording.
RECORDING_SPEEDS = (1, 1.5, 2, 4, 8, 16)  # The same as in record.js and record-page.js.
SOUND_RATE = 48000
OPUS_START_SAMPLES = 312  # The encoder of Chrome adds this silence at the start.
MAX_NAME_BYTES = 150
WAITING_PARTS = 200  # So that a slow disk does not fill the memory.
MAX_URL_LENGTH = 4096
MAX_STREAMS = 4
HEADERS = {"referer": "Referer", "origin": "Origin", "user-agent": "User-Agent"}
# Parts of a video that load at the same time.
PARALLEL_PARTS = 16
MAX_SECONDS = 100 * 3600
CHOICE_SECONDS = 600  # The addresses of a video work only for some time.
# The qualities to offer: 8K, 4K, the best H.264 one (1080p at most), and smaller ones.
SOUND = "sound"  # Instead of a limit: no picture, saved as M4A.
LIMITS = (4320, 2160, None, 720, 480, SOUND)
FULL_HD = 1080
HERE = os.path.dirname(os.path.abspath(__file__))
SAVED = os.path.join(HERE, "saved.json")  # The ids and paths of the last videos.
MAX_SAVED = 10


def check_url(value):
    """Returns the address if it is a plain web address, else raises ValueError."""
    if not isinstance(value, str) or not 0 < len(value) <= MAX_URL_LENGTH:
        raise ValueError("The page address is not valid.")
    if any(ord(char) <= 32 or ord(char) == 127 for char in value):
        raise ValueError("The page address is not valid.")
    parts = urlsplit(value)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise ValueError("Only http and https pages can be downloaded.")
    if parts.username is not None or parts.password is not None:
        raise ValueError("The page address must not contain a password.")
    return value


def check_stream(value):
    """Returns (address, headers, cookies) of a video list, else raises ValueError."""
    headers = value.get("headers") if isinstance(value, dict) else None
    if not isinstance(headers, dict):
        raise ValueError("The message is not valid.")
    for text in headers.values():
        if not isinstance(text, str) or any(ord(char) < 32 or ord(char) == 127 for char in text):
            raise ValueError("The message is not valid.")
    known = {HEADERS[name]: text for name, text in headers.items() if name in HEADERS}
    return check_url(value.get("url")), known, headers.get("cookie", "")


def cookie_file(url, cookies):
    """The cookies in the format that yt-dlp reads. They go only to the host of the list."""
    lines = ["# Netscape HTTP Cookie File"]
    parts = urlsplit(url)
    secure = "TRUE" if parts.scheme == "https" else "FALSE"
    for pair in cookies.split("; "):
        name, equals, value = pair.partition("=")
        if name and equals and "\t" not in pair:
            lines.append("\t".join([parts.hostname, "FALSE", "/", secure, "0", name, value]))
    return "\n".join(lines) + "\n"


def base_command(config, limit=None):
    # H.264 and AAC in MP4 play in every Mac app.
    order = "vcodec:h264,lang,quality,res,fps,hdr:12,acodec:aac"
    if isinstance(limit, int) and limit > FULL_HD:
        # Sites have no H.264 for this. AV1 comes first: newer Macs can play it.
        order = "res:{},vcodec,lang,quality,fps,hdr:12,acodec:aac".format(limit)
    elif isinstance(limit, int):
        order = "res:{},{}".format(limit, order)
    command = [
        config["yt_dlp"],
        "--ignore-config",
        "--no-playlist",
        "--playlist-items", "1",
        "--match-filters", "!is_live",
        "--concurrent-fragments", str(PARALLEL_PARTS),
    ]
    for name, value in config.get("headers", {}).items():
        command += ["--add-headers", name + ":" + value]
    if config.get("cookies"):
        command += ["--cookies", config["cookies"]]
    if limit == SOUND:
        # If a site has no separate sound, this takes a small video and cuts it out.
        command += [
            "--format", "ba[acodec^=mp4a]/ba[acodec^=aac]/ba/b",
            "--format-sort", "res:480,acodec:aac",
            "--extract-audio",
            "--audio-format", "m4a",
        ]
    else:
        command += [
            "--format-sort", order,
            "--merge-output-format", "mp4",
            "--remux-video", "mp4",
        ]
    if config.get("ffmpeg"):
        command += ["--ffmpeg-location", config["ffmpeg"]]
    if config.get("js_runtime"):
        command += ["--js-runtimes", config["js_runtime"]]
    return command


def lookup_command(config, url):
    return base_command(config) + ["--dump-json", "--", url]


def size_command(config, info, limit):
    fields = "width", "height", "filesize", "filesize_approx", "tbr", "duration"
    template = "SIZE " + " ".join("%({})s".format(field) for field in fields)
    return base_command(config, limit) + ["--simulate", "--print", template, "--load-info-json", info]


def quality_name(choice):
    """The end of the file name, so that two qualities do not get the same name."""
    side = choice["side"]
    if choice["sound"] or not side:
        return ""
    return " 8K" if side >= 4000 else " 4K" if side >= 2000 else " {}p".format(side)


def check_part(message, seconds):
    """Returns (start, end) of the part to save, or None for the whole video."""
    if "start" not in message:
        return None
    start, end = message["start"], message.get("end")
    longest = seconds or MAX_SECONDS
    if type(start) is not int or not 0 <= start < longest:
        raise ValueError("The message is not valid.")
    if end is not None and (type(end) is not int or not start < end <= longest):
        raise ValueError("The message is not valid.")
    return start, end


def clock(seconds):
    """A time for a file name, which can't have a colon."""
    hours, rest = divmod(seconds, 3600)
    return ("{}.{:02}.{:02}" if hours else "{1}.{2:02}").format(hours, *divmod(rest, 60))


def part_name(part):
    if part is None:
        return ""
    start, end = part
    return " {}-{}".format(clock(start), "end" if end is None else clock(end))


def save_command(config, info, limit, name="", part=None):
    sections = []
    if part is not None:
        start, end = part
        sections = ["--download-sections", "*{}-{}".format(start, "inf" if end is None else end)]
    title = "%(title).150B [%(id)s]"
    if config.get("title"):  # A video list has no title of its own.
        title = config["title"].replace("%", "%%")
    return base_command(config, limit) + sections + [
        "--paths", config["folder"],
        # Unfinished files stay in the temporary folder, which is removed at the end.
        "--paths", "temp:" + os.path.dirname(info),
        "--output", title + name + ".%(ext)s",
        # Without this, yt-dlp leaves out a missing part and still says "saved".
        "--abort-on-unavailable-fragments",
        "--newline",
        "--progress",
        "--no-simulate",
        "--progress-template",
        "download:PROGRESS %(info.vcodec)s %(progress._percent_str)s",
        "--print", "after_move:FILE %(filepath)s",
        "--load-info-json", info,
    ]


def parse_size(line):
    """Turns a SIZE line into (quality such as 1080, size in bytes, exact)."""

    def number(text):
        try:
            return float(text)
        except ValueError:
            return 0

    width, height, size, about, rate, seconds = map(number, line.split()[1:7])
    # Without a size, use the bit rate (kbit/s) and the length.
    guess = about or rate * 1000 / 8 * seconds
    # A wide film of 1920x800 is also called 1080p.
    quality = max(min(width, height), max(width, height) * 9 / 16)
    return round(quality), int(size or guess) or None, size > 0


def parse_line(line):
    """Turns one line of yt-dlp output into a message for the extension."""
    if line.startswith("FILE "):
        return {"path": line[5:]}
    if line.startswith("PROGRESS "):
        fields = line.split()
        try:
            percent = float(fields[-1].rstrip("%"))
        except ValueError:
            return None
        return {"percent": percent, "part": "sound" if fields[1] == "none" else "video"}
    if line.startswith("ERROR: "):
        return {"error": line[7:][:300]}
    return None


def read_saved(record):
    """Returns {id: path} of the last saved videos."""
    try:
        with open(record, encoding="utf-8") as file:
            saved = json.load(file)
    except (FileNotFoundError, ValueError):
        return {}
    # An older helper wrote one video as {"id", "path"}.
    return {} if "path" in saved else saved


def remember(path, record=SAVED):
    """Notes the saved video and returns the message for the extension."""
    number = secrets.token_hex(16)
    saved = dict([*read_saved(record).items(), (number, path)][-MAX_SAVED:])
    with open(record, "w", encoding="utf-8") as file:
        json.dump(saved, file)
    return {"file": os.path.basename(path), "id": number}


def find_saved(value, record=SAVED):
    """Returns the path of the video with this id, else raises ValueError."""
    path = read_saved(record).get(value) if isinstance(value, str) else None
    if path is None:
        raise ValueError("Only the last saved videos can be shown.")
    if not os.path.isfile(path):
        raise ValueError("The video was moved or deleted.")
    return path


def safe_name(title):
    """Turns the title of a page into a file name without its ending."""
    if not isinstance(title, str):
        raise ValueError("The message is not valid.")
    text = "".join(
        " " if unicodedata.category(char)[0] in "CZ" or char in '/\\:*?"<>|' else char
        for char in title
    )
    text = " ".join(text.split()).lstrip(". ")
    return text.encode()[:MAX_NAME_BYTES].decode(errors="ignore").strip() or "Video"


def free_path(folder, name):
    """Returns a path that no file has yet."""
    path = os.path.join(folder, name + ".mp4")
    number = 2
    while os.path.lexists(path):
        path = os.path.join(folder, "{} ({}).mp4".format(name, number))
        number += 1
    return path


def decode(value):
    try:
        return base64.b64decode(value, validate=True)
    except (TypeError, ValueError):
        raise ValueError("The message is not valid.") from None


def is_number(value):
    return type(value) in (int, float)


def check_finish(value, parts):
    """Returns the speed, the time where each part of the sound starts, and the length."""
    if not isinstance(value, dict):
        raise ValueError("The message is not valid.")
    speed, starts, seconds = (value.get(key) for key in ("speed", "starts", "seconds"))
    if not is_number(seconds) or not 0 < seconds < MAX_SECONDS:
        raise ValueError("The message is not valid.")
    if not is_number(speed) or speed not in RECORDING_SPEEDS or not isinstance(starts, list):
        raise ValueError("The message is not valid.")
    if len(starts) != parts or not all(map(is_number, starts)):
        raise ValueError("The message is not valid.")
    if any(not a <= b for a, b in zip([0] + starts, starts + [float("inf")])):
        raise ValueError("The message is not valid.")
    return speed, starts, seconds


def sound_list(speed, sounds):
    """Tells ffmpeg to play the parts of the sound, each at its own time."""
    lines = ["ffconcat version 1.0"]
    for (part, start), following in zip(sounds, sounds[1:] + [None]):
        lines.append("file audio-{}.mkv".format(part))
        if following:
            seconds = (following[1] - start) / speed  # The recording is faster.
            lines += ["outpoint {:.6f}".format(seconds), "duration {:.6f}".format(seconds)]
    return "\n".join(lines) + "\n"


def recording_arguments(folder, speed, sounds, seconds):
    reader = ["-protocol_whitelist", "file"]
    command = reader + ["-f", "matroska", "-i", os.path.join(folder, "video.mkv")]
    if sounds:
        command += reader + ["-f", "concat", "-i", os.path.join(folder, "audio.txt")]
        # The first step closes the gaps between the parts. The second step plays the
        # samples slower, because the recording is faster and higher.
        tune = (
            "aresample={0}:async=1:min_hard_comp=0.03:first_pts=0,"
            "atrim=start_sample={3},asetpts=PTS-STARTPTS,"
            "asetrate={1},aresample={0},adelay={2}:all=1"
        ).format(
            SOUND_RATE, round(SOUND_RATE / speed), round(sounds[0][1] * 1000), OPUS_START_SAMPLES
        )
        command += ["-filter:a", tune, "-c:a", "aac", "-b:a", "192k"]
    return command + [
        "-t", "{:.3f}".format(seconds),
        "-c:v", "copy",
        "-video_track_timescale", "90000",
        "-movflags", "+faststart",
        "-f", "mp4", os.path.join(folder, "joined.mp4"),
    ]


def read_message(stream, limit=MAX_MESSAGE_BYTES):
    header = stream.read(4)
    if len(header) < 4:
        return None
    (size,) = struct.unpack("=I", header)
    if size > limit:
        raise ValueError("The message is too long.")
    return json.loads(stream.read(size))


def send(message):
    data = json.dumps(message).encode()
    sys.stdout.buffer.write(struct.pack("=I", len(data)) + data)
    sys.stdout.buffer.flush()


class Chrome(threading.Thread):
    """Reads the messages. When Chrome leaves, it stops yt-dlp and this program."""

    def __init__(self):
        super().__init__(daemon=True)
        self.messages = queue.Queue(maxsize=WAITING_PARTS)
        self.limit = MAX_MESSAGE_BYTES
        self.processes = []
        self.folder = None  # The temporary folder of this video.

    def run(self):
        while True:
            try:
                message = read_message(sys.stdin.buffer, self.limit)
            except ValueError:
                message = {}
            if message is None:
                # Chrome closes stdin when the user cancels or quits Chrome.
                self.leave()
            self.messages.put(message)

    def leave(self):
        for process in self.processes:
            if process.poll() is not None:
                continue
            try:
                os.killpg(process.pid, signal.SIGTERM)
            except (ProcessLookupError, PermissionError):
                pass
        if self.folder:
            shutil.rmtree(self.folder, ignore_errors=True)
        # Not a normal exit: this thread can still hold the lock on stdin.
        os._exit(0)

    def start_process(self, config, command, stderr=subprocess.STDOUT):
        process = subprocess.Popen(
            command,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=stderr,
            encoding="utf-8",
            errors="replace",
            env={**os.environ, "PATH": config["path"], "PYTHONUNBUFFERED": "1", "PYTHONUTF8": "1"},
            start_new_session=True,
        )
        self.processes.append(process)
        return process


def look_up_streams(chrome, config, streams, info):
    """Finds the best of the video lists of a page, and writes it to the file info."""
    best = None
    problem = None
    for number, (url, headers, cookies) in enumerate(streams):
        path = "{}-{}".format(info, number)
        options = {"headers": headers}
        if cookies:
            options["cookies"] = path + "-cookies"
            with open(options["cookies"], "w", encoding="utf-8") as file:
                file.write(cookie_file(url, cookies))
        try:
            look_up(chrome, {**config, **options}, url, path)
        except ValueError as error:
            problem = problem or error
            continue
        with open(path, encoding="utf-8") as file:
            found = json.load(file)
        # The main list has all qualities. The list of one quality or of the sound has one.
        rank = (len(found.get("formats") or []), found.get("duration") or 0)
        if best is None or rank > best[0]:
            best = (rank, path, options)
    if best is None:
        raise problem
    _, path, options = best
    os.replace(path, info)
    return options


def look_up(chrome, config, url, info):
    """Writes what yt-dlp knows about the video to the file info."""
    process = chrome.start_process(config, lookup_command(config, url), subprocess.PIPE)
    output, errors = process.communicate()
    found = next((line for line in output.splitlines() if line.startswith("{")), None)
    if found is None:
        results = [parse_line(line.strip()) for line in errors.splitlines()]
        messages = [result["error"] for result in results if result and "error" in result]
        raise ValueError(messages[-1] if messages else "No video was saved from this page.")
    with open(info, "w", encoding="utf-8") as file:
        file.write(found)


def find_choices(chrome, config, info):
    """Returns [(limit, message)], best quality first. This uses no internet."""
    processes = [
        chrome.start_process(config, size_command(config, info, limit)) for limit in LIMITS
    ]
    choices = []
    for limit, process in zip(LIMITS, processes):
        lines = [line for line in process.communicate()[0].splitlines() if line.startswith("SIZE ")]
        if not lines:
            continue
        side, size, exact = parse_size(lines[0])
        sound = limit == SOUND
        # Without 4K, the first lookups find a smaller video in a newer format.
        if not sound and (limit or 0) > FULL_HD and side <= FULL_HD:
            continue
        # A video that has no smaller quality gives the same one again.
        if not sound and choices and side >= choices[-1][1]["side"]:
            continue
        choices.append((limit, {"side": side, "size": size, "exact": exact, "sound": sound}))
    if not choices:
        raise ValueError("No video was saved from this page.")
    return choices


def wait_for_choice(chrome, choices, seconds):
    """Returns (limit, choice, part)."""
    send({"choices": [message for _, message in choices], "seconds": seconds})
    try:
        message = chrome.messages.get(timeout=CHOICE_SECONDS)
    except queue.Empty:
        raise ValueError("No size was chosen.") from None
    number = message.get("choice") if isinstance(message, dict) else None
    if type(number) is not int or not 0 <= number < len(choices):
        raise ValueError("The message is not valid.")
    return choices[number] + (check_part(message, seconds),)


def save(chrome, config, info, limit, name, part=None):
    process = chrome.start_process(config, save_command(config, info, limit, name, part))
    last = None
    saved = failed = False
    for line in process.stdout:
        result = parse_line(line.strip())
        if result is None or result == last:
            continue
        last = result
        if "path" in result:
            result = remember(result["path"])
        saved = saved or "file" in result
        failed = failed or "error" in result
        send(result)
    process.wait()
    if not saved and not failed:
        raise ValueError("No video was saved from this page.")


def receive_recording(chrome):
    """Writes the parts to files and returns the speed and the starts of the sound."""
    parts = 0
    with open(os.path.join(chrome.folder, "video.mkv"), "wb") as video:
        while True:
            message = chrome.messages.get()
            if not isinstance(message, dict) or len(message) != 1:
                raise ValueError("The message is not valid.")
            ((key, value),) = message.items()
            if key == "begin":  # Also when it starts again, for example at a lower speed.
                video.seek(0)
                video.truncate()
                parts = 0
            elif key == "video":
                video.write(decode(value))
            elif key == "audio" and isinstance(value, dict):
                part = value.get("part")
                if type(part) is not int or not 0 <= part <= parts:
                    raise ValueError("The message is not valid.")
                path = os.path.join(chrome.folder, "audio-{}.mkv".format(part))
                with open(path, "wb" if part == parts else "ab") as file:
                    file.write(decode(value.get("data")))
                parts = max(parts, part + 1)
            elif key == "finish":
                return check_finish(value, parts)
            else:
                raise ValueError("The message is not valid.")


def run_ffmpeg(chrome, config, arguments):
    command = [config["ffmpeg"], "-hide_banner", "-loglevel", "error", "-nostdin", "-y"]
    process = chrome.start_process(config, command + arguments)
    output = process.communicate()[0]
    if process.returncode != 0:
        raise ValueError("ffmpeg failed: " + output.strip()[-300:])


def finish_file(chrome, config, name):
    path = free_path(config["folder"], name)
    shutil.move(os.path.join(chrome.folder, "joined.mp4"), path)
    send(remember(path))


def receive_parts(chrome):
    parts = Parts(chrome.folder)
    while True:
        message = chrome.messages.get()
        if not isinstance(message, dict) or len(message) != 1:
            raise ValueError("The message is not valid.")
        ((key, value),) = message.items()
        if key == "part" and isinstance(value, dict) and is_number(value.get("offset")):
            parts.track(value.get("track")).add(value["offset"], decode(value.get("data")))
        elif key == "reset":
            parts.track(value).reset()
        elif key == "finish" and isinstance(value, dict) and is_number(value.get("seconds")):
            return parts.write(value["seconds"])
        else:
            raise ValueError("The message is not valid.")


def join_runs(folder, name, runs):
    """Returns the ffmpeg input for the files of a track, each at its own time."""
    reader = ["-protocol_whitelist", "file"]
    if len(runs) == 1:
        return reader + ["-f", "mp4", "-i", runs[0][0]]
    lines = ["ffconcat version 1.0"]
    for (path, start, _), following in zip(runs, runs[1:] + [None]):
        lines.append("file " + os.path.basename(path))
        if following:
            lines.append("duration {:.6f}".format(following[1] - start))
    path = os.path.join(folder, name + ".txt")
    with open(path, "w", encoding="utf-8") as file:
        file.write("\n".join(lines) + "\n")
    return reader + ["-f", "concat", "-i", path]


def parts_arguments(folder, picture, sound):
    arguments = join_runs(folder, "picture", picture)
    if sound:
        arguments += join_runs(folder, "sound", sound)
    arguments += ["-map", "0:v:0", "-map", "1:a:0" if sound else "0:a:0?"]
    if len(picture) == 1:
        arguments += ["-c:v", "copy"]
    else:
        # The player changed the quality, so make all of the picture the same size.
        height = max(run[2] for run in picture)
        encoder = ["h264_videotoolbox", "-q:v", "65"] if sys.platform == "darwin" else ["libx264"]
        size = "scale=-2:{0}:flags=bicubic,setsar=1,format=yuv420p".format(height - height % 2)
        arguments += ["-filter:v", size, "-c:v"] + encoder
    arguments += ["-c:a", "copy"] if len(sound or picture) == 1 else ["-c:a", "aac", "-b:a", "192k"]
    return arguments + ["-movflags", "+faststart", "-f", "mp4", os.path.join(folder, "joined.mp4")]


def save_parts(chrome, config, name):
    """Joins the parts that the player loaded. The quality stays the same."""
    picture, sound = receive_parts(chrome)
    run_ffmpeg(chrome, config, parts_arguments(chrome.folder, picture, sound))
    finish_file(chrome, config, name)


def save_recording(chrome, config, name):
    """Joins the picture and the sound to a video at the normal speed."""
    speed, starts, seconds = receive_recording(chrome)
    # A very short part can be empty.
    sounds = [
        (part, start)
        for part, start in enumerate(starts)
        if os.path.getsize(os.path.join(chrome.folder, "audio-{}.mkv".format(part))) > 0
    ]
    with open(os.path.join(chrome.folder, "audio.txt"), "w", encoding="utf-8") as file:
        file.write(sound_list(speed, sounds))
    run_ffmpeg(chrome, config, recording_arguments(chrome.folder, speed, sounds, seconds))
    finish_file(chrome, config, name)


def get_version(chrome, config):
    process = chrome.start_process(config, [config["yt_dlp"], "--ignore-config", "--version"])
    return process.communicate()[0].strip()


def days_since(version, today):
    """The version of yt-dlp is its date, such as 2026.12.12. Returns None for others."""
    try:
        released = datetime.date(*map(int, version.split(".")[:3]))
    except (TypeError, ValueError):
        return None
    return max(0, (today - released).days)


def update_command(program):
    """Returns the command that updates yt-dlp in the way that it was installed."""
    folders = os.path.realpath(program).split(os.sep)
    if "Cellar" not in folders:
        return [program, "--ignore-config", "--update"]
    prefix = os.sep.join(folders[:folders.index("Cellar")])
    return [os.path.join(prefix, "bin", "brew"), "upgrade", "--formula", "yt-dlp"]


def update(chrome, config):
    """Updates yt-dlp and returns True if the version changed."""
    before = get_version(chrome, config)
    # Homebrew also reads these. The others keep it quick and quiet.
    quiet = {"HOMEBREW_NO_ANALYTICS": "1", "HOMEBREW_NO_ENV_HINTS": "1", "HOMEBREW_NO_ASK": "1",
             "HOMEBREW_NO_INSTALL_CLEANUP": "1", "HOMEBREW_NO_COLOR": "1"}
    os.environ.update(quiet)
    process = chrome.start_process(config, update_command(config["yt_dlp"]))
    output = process.communicate()[0]
    if process.returncode != 0:
        if "pip" in output:
            raise ValueError("Please update yt-dlp yourself, it came from pip.")
        raise ValueError("Update failed: " + output.strip()[-300:])
    return get_version(chrome, config) != before


def main():
    chrome = Chrome()
    try:
        message = read_message(sys.stdin.buffer)
        if message is None:
            return
        if not isinstance(message, dict):
            raise ValueError("The message is not valid.")
        if "show" in message:
            subprocess.run(["open", "-R", find_saved(message["show"])], check=False)
            return
        is_program = "age" in message or "update" in message
        is_stream = "record" in message or "collect" in message
        if is_stream:
            name = safe_name(message.get("record", message.get("collect")))
        elif not is_program:
            streams = message.get("streams")
            if streams is None:
                url = check_url(message.get("url"))
            elif isinstance(streams, list) and 0 < len(streams) <= MAX_STREAMS:
                streams = [check_stream(stream) for stream in streams]
                title = safe_name(message.get("title"))
            else:
                raise ValueError("The message is not valid.")
        with open(os.path.join(HERE, "config.json"), encoding="utf-8") as file:
            config = json.load(file)
        config["folder"] = os.path.expanduser("~/Downloads")
        chrome.folder = tempfile.mkdtemp(prefix="browser-bull-")
        if is_program:
            chrome.start()
            if "update" in message:
                send({"updated": update(chrome, config)})
            else:
                send({"days": days_since(get_version(chrome, config), datetime.date.today())})
            chrome.leave()
        if is_stream:
            if not config.get("ffmpeg") or not os.path.isfile(config["ffmpeg"]):
                raise ValueError("ffmpeg was not found.")
            chrome.limit = MAX_PART_BYTES
            chrome.start()
            (save_recording if "record" in message else save_parts)(chrome, config, name)
            chrome.leave()
        chrome.start()
        info = os.path.join(chrome.folder, "video.json")
        if streams:
            config.update(look_up_streams(chrome, config, streams, info), title=title)
        else:
            look_up(chrome, config, url, info)
        limit, name, part = None, "", None
        if message.get("choose"):
            with open(info, encoding="utf-8") as file:
                seconds = json.load(file).get("duration")
            choices = find_choices(chrome, config, info)
            limit, choice, part = wait_for_choice(chrome, choices, seconds)
            name = quality_name(choice) + part_name(part)
        save(chrome, config, info, limit, name, part)
    except ValueError as error:
        send({"error": str(error) or "The message is not valid."})
    except FileNotFoundError:
        send({"error": "yt-dlp was not found. Run the helper installer again."})
    except BrokenPipeError:
        pass  # Chrome is gone.
    except OSError as error:  # For example, no space left on the disk.
        send({"error": error.strerror or "The video was not saved."})
    if chrome.folder:
        chrome.leave()


if __name__ == "__main__":
    main()
