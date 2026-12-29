#!/usr/bin/python3
"""Downloads one video with yt-dlp for the Browser Bull extension.

Chrome starts this program (native messaging) and only for the extension id in
the host file that install.py writes. It accepts one message:

  {"url": "..."}   download the video on this page
  {"show": "..."}  show the last saved video in Finder, by the id it got

Nothing in a message can become a yt-dlp option, a shell command or a file path.
"""
import json
import os
import secrets
import signal
import struct
import subprocess
import sys
import threading
from urllib.parse import urlsplit

MAX_MESSAGE_BYTES = 8192
MAX_URL_LENGTH = 2048
HERE = os.path.dirname(os.path.abspath(__file__))
SAVED = os.path.join(HERE, "saved.json")  # The id and path of the last video.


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


def build_command(config, url):
    command = [
        config["yt_dlp"],
        "--ignore-config",
        "--no-playlist",
        "--playlist-items", "1",
        "--match-filters", "!is_live",
        # H.264 and AAC in MP4 play in every Mac app. This is 1080p at most.
        "--preset-alias", "mp4",
        "--paths", config["folder"],
        "--output", "%(title).150B [%(id)s].%(ext)s",
        "--newline",
        "--progress",
        "--no-simulate",
        "--progress-template",
        "download:PROGRESS %(info.vcodec)s %(progress._percent_str)s",
        "--print", "after_move:FILE %(filepath)s",
    ]
    if config.get("ffmpeg"):
        command += ["--ffmpeg-location", config["ffmpeg"]]
    if config.get("js_runtime"):
        command += ["--js-runtimes", config["js_runtime"]]
    return command + ["--", url]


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


def remember(path, record=SAVED):
    """Notes the saved video and returns the message for the extension."""
    saved = {"id": secrets.token_hex(16), "path": path}
    with open(record, "w", encoding="utf-8") as file:
        json.dump(saved, file)
    return {"file": os.path.basename(path), "id": saved["id"]}


def find_saved(value, record=SAVED):
    """Returns the path of the video with this id, else raises ValueError."""
    try:
        with open(record, encoding="utf-8") as file:
            saved = json.load(file)
    except FileNotFoundError:
        saved = {}
    if not isinstance(value, str) or saved.get("id") != value:
        raise ValueError("Only the last saved video can be shown.")
    if not os.path.isfile(saved["path"]):
        raise ValueError("The video was moved or deleted.")
    return saved["path"]


def read_message(stream):
    header = stream.read(4)
    if len(header) < 4:
        return None
    (size,) = struct.unpack("=I", header)
    if size > MAX_MESSAGE_BYTES:
        raise ValueError("The message is too long.")
    return json.loads(stream.read(size))


def send(message):
    data = json.dumps(message).encode()
    sys.stdout.buffer.write(struct.pack("=I", len(data)) + data)
    sys.stdout.buffer.flush()


def stop(process):
    try:
        os.killpg(process.pid, signal.SIGTERM)
    except ProcessLookupError:
        pass


def stop_when_chrome_leaves(process):
    # Chrome closes stdin when the user cancels or quits Chrome.
    sys.stdin.buffer.read(1)
    stop(process)


def main():
    try:
        message = read_message(sys.stdin.buffer)
        if message is None:
            return
        if isinstance(message, dict) and "show" in message:
            subprocess.run(["open", "-R", find_saved(message["show"])], check=False)
            return
        url = check_url(message.get("url") if isinstance(message, dict) else None)
    except ValueError as error:
        send({"error": str(error) or "The message is not valid."})
        return

    with open(os.path.join(HERE, "config.json"), encoding="utf-8") as file:
        config = json.load(file)
    config["folder"] = os.path.expanduser("~/Downloads")

    try:
        process = subprocess.Popen(
            build_command(config, url),
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            encoding="utf-8",
            errors="replace",
            env={**os.environ, "PATH": config["path"], "PYTHONUNBUFFERED": "1", "PYTHONUTF8": "1"},
            start_new_session=True,
        )
    except OSError:
        send({"error": "yt-dlp was not found. Run the helper installer again."})
        return
    threading.Thread(target=stop_when_chrome_leaves, args=(process,), daemon=True).start()

    last = None
    saved = failed = False
    try:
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
            send({"error": "No video was saved from this page."})
    except BrokenPipeError:
        stop(process)
    # Not a normal exit: the thread can still hold the lock on stdin.
    os._exit(0)


if __name__ == "__main__":
    main()
