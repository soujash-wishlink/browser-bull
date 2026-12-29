#!/usr/bin/env python3
"""Installs the Enhanced Browser helper for Google Chrome on macOS.

  /usr/bin/python3 helper/install.py              install or update
  /usr/bin/python3 helper/install.py --uninstall  remove

It copies the helper out of this folder, so a later change to this folder does
not change the program that Chrome starts until you run the installer again.
"""
import hashlib
import json
import os
import shutil
import sys

HOST = "com.browserbull.helper"
SOURCE = os.path.dirname(os.path.abspath(__file__))
EXTENSION = os.path.dirname(SOURCE)
SUPPORT = os.path.expanduser("~/Library/Application Support")
# The first name of the extension. A new folder or host name would need a new install.
TARGET = os.path.join(SUPPORT, "Browser Bull")
HOSTS = os.path.join(SUPPORT, "Google/Chrome/NativeMessagingHosts")
HOST_FILE = os.path.join(HOSTS, HOST + ".json")
PROGRAM = "browser_bull_helper.py"
MODULE = "parts.py"
CONFIG = "config.json"
FILES = (PROGRAM, MODULE, CONFIG)
SEARCH = os.pathsep.join(
    [
        # Homebrew first: a yt-dlp from pip is often old, and sites change.
        "/opt/homebrew/bin",
        "/usr/local/bin",
        os.environ.get("PATH", ""),
        os.path.expanduser("~/.local/bin"),
        "/usr/bin",
        "/bin",
    ]
)


def extension_id(folder):
    """Chrome makes the id of an unpacked extension from its folder path."""
    digest = hashlib.sha256(folder.encode()).hexdigest()[:32]
    return "".join(chr(ord("a") + int(char, 16)) for char in digest)


def uninstall():
    for path in [HOST_FILE] + [os.path.join(TARGET, name) for name in FILES + ("saved.json",)]:
        if os.path.exists(path):
            os.remove(path)
            print("Removed", path)
    if os.path.isdir(TARGET) and not os.listdir(TARGET):
        os.rmdir(TARGET)


def write(path, text, mode):
    with open(path, "w", encoding="utf-8") as file:
        file.write(text)
    os.chmod(path, mode)
    print("Wrote", path)


def install():
    if sys.platform != "darwin":
        sys.exit("This installer works on macOS only.")
    tools = {name: shutil.which(name, path=SEARCH) for name in ("yt-dlp", "ffmpeg", "deno", "node")}
    missing = [name for name in ("yt-dlp", "ffmpeg") if not tools[name]]
    if missing:
        sys.exit("Missing: {0}. Install with: brew install {0}".format(" ".join(missing)))

    folders = [os.path.dirname(path) for path in tools.values() if path]
    config = {
        "yt_dlp": tools["yt-dlp"],
        "ffmpeg": tools["ffmpeg"],
        "path": os.pathsep.join(dict.fromkeys(folders + ["/usr/bin", "/bin"])),
    }
    # YouTube needs a JavaScript runtime. yt-dlp finds deno without an option.
    if tools["node"] and not tools["deno"]:
        config["js_runtime"] = "node:" + tools["node"]

    os.makedirs(TARGET, mode=0o700, exist_ok=True)
    os.makedirs(HOSTS, exist_ok=True)
    helper = os.path.join(TARGET, PROGRAM)
    for name, mode in ((MODULE, 0o600), (PROGRAM, 0o700)):
        with open(os.path.join(SOURCE, name), encoding="utf-8") as file:
            write(os.path.join(TARGET, name), file.read(), mode)
    write(os.path.join(TARGET, CONFIG), json.dumps(config, indent=2) + "\n", 0o600)
    host = {
        "name": HOST,
        "description": "Enhanced Browser video downloads",
        "path": helper,
        "type": "stdio",
        "allowed_origins": ["chrome-extension://{}/".format(extension_id(EXTENSION))],
    }
    write(HOST_FILE, json.dumps(host, indent=2) + "\n", 0o600)
    print("Done. Only the extension in", EXTENSION, "can use the helper.")


if __name__ == "__main__":
    if sys.argv[1:] == ["--uninstall"]:
        uninstall()
    elif sys.argv[1:]:
        sys.exit(__doc__)
    else:
        install()
