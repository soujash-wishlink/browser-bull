"""Joins the parts of a video that a player loaded (fragmented MP4) to files for ffmpeg.

A player loads a part twice after a jump, or in another quality. For each time in the
video, this keeps the part with the best quality.
"""
import hashlib
import os
import struct

MAX_HEADER_BYTES = 16 * 1024 * 1024
MAX_BOX_BYTES = 512 * 1024 * 1024
NEAR = 0.1  # Seconds. Two parts can have a small space between them.
MAX_GAP = 0.6
PROTECTED = {b"encv", b"enca"}
CONTAINERS = {b"moov", b"trak", b"mdia", b"minf", b"stbl", b"mvex", b"moof", b"traf"}


class PartsError(ValueError):
    pass


def boxes(data, start=0, end=None):
    """Yields (type, start of the content, end) of each box."""
    end = len(data) if end is None else end
    while start + 8 <= end:
        size, kind = struct.unpack_from(">I4s", data, start)
        head = 8
        if size == 1 and start + 16 <= end:
            (size,) = struct.unpack_from(">Q", data, start + 8)
            head = 16
        elif size == 0:
            size = end - start
        if size < head or start + size > end:
            raise PartsError("The parts of the video are not valid.")
        yield kind, start + head, start + size
        start += size


def walk(data, start=0, end=None, path=()):
    """Yields (path, start, end) of all boxes, also inside other boxes."""
    for kind, first, last in boxes(data, start, end):
        yield path + (kind,), first, last
        if kind in CONTAINERS:
            yield from walk(data, first, last, path + (kind,))


class Init:
    """The header of a quality: what its parts need to play."""

    def __init__(self, data):
        self.data = data
        self.tracks = {}  # Track id to its time scale.
        self.default = {}  # Track id to the default length of a frame.
        self.kinds = set()
        self.height = 0
        track = None
        for path, start, _ in walk(data):
            kind = path[-1]
            if kind == b"tkhd":
                long = data[start] == 1
                (track,) = struct.unpack_from(">I", data, start + (20 if long else 12))
                (height,) = struct.unpack_from(">I", data, start + (92 if long else 80))
                self.height = max(self.height, height >> 16)
            elif kind == b"mdhd":
                (self.tracks[track],) = struct.unpack_from(
                    ">I", data, start + (20 if data[start] == 1 else 12)
                )
            elif kind == b"hdlr" and b"mdia" in path:
                self.kinds.add(bytes(data[start + 8:start + 12]))
            elif kind == b"trex":
                number, _, length = struct.unpack_from(">III", data, start + 4)
                self.default[number] = length
            elif kind == b"pssh" or (kind == b"stsd" and data[start + 12:start + 16] in PROTECTED):
                raise PartsError("DRM")  # Copy-protected.
        if not self.tracks or 0 in self.tracks.values():
            raise PartsError("The parts of the video are not valid.")


def read_moof(moof, init, offset):
    """Returns (start, end) in seconds and the moof with its times moved by offset."""
    moof = bytearray(moof)
    start = end = None
    track = length = None
    time = 0
    for path, first, _ in list(walk(moof)):
        kind = path[-1]
        flags = struct.unpack_from(">I", moof, first)[0] & 0xFFFFFF if first + 4 <= len(moof) else 0
        if kind == b"tfhd":
            (track,) = struct.unpack_from(">I", moof, first + 4)
            if track not in init.tracks:
                raise PartsError("The parts of the video are not valid.")
            length = init.default.get(track, 0)
            at = first + 8 + (8 if flags & 1 else 0) + (4 if flags & 2 else 0)
            if flags & 8:
                (length,) = struct.unpack_from(">I", moof, at)
        elif kind == b"tfdt":
            scale = init.tracks[track]
            form = ">Q" if moof[first] == 1 else ">I"
            (time,) = struct.unpack_from(form, moof, first + 4)
            time = max(0, time + round(offset * scale))
            if form == ">I" and time >= 2 ** 32:
                raise PartsError("The parts of the video are not valid.")
            struct.pack_into(form, moof, first + 4, time)
        elif kind == b"trun":
            scale = init.tracks[track]
            (count,) = struct.unpack_from(">I", moof, first + 4)
            total = count * length
            if flags & 0x100:  # Each frame has its own length.
                at = first + 8 + (4 if flags & 1 else 0) + (4 if flags & 4 else 0)
                step = 4 * bin(flags & 0xF00).count("1")
                total = sum(
                    struct.unpack_from(">I", moof, at + step * number)[0] for number in range(count)
                )
            if start is None:
                start, end = time / scale, (time + total) / scale
            else:
                start, end = min(start, time / scale), max(end, (time + total) / scale)
            time += total
    if start is None:
        raise PartsError("The parts of the video are not valid.")
    return start, end, bytes(moof)


class Track:
    """The parts of one SourceBuffer of the page."""

    def __init__(self, path):
        self.path = path
        self.file = open(path, "w+b")
        self.waiting = bytearray()
        self.offset = 0
        self.inits = {}
        self.init = None
        self.start_box = b""  # A ftyp box that waits for its moov.
        self.moof = None
        self.parts = []  # (start, end, init, place in the file, length)

    def reset(self):
        self.waiting.clear()
        self.moof = None

    def add(self, offset, data):
        if not self.waiting and self.moof is None:
            self.offset = offset
        self.waiting += data
        at = 0
        while at + 16 <= len(self.waiting) or (at + 8 <= len(self.waiting)):
            size, kind = struct.unpack_from(">I4s", self.waiting, at)
            if size == 1:
                if at + 16 > len(self.waiting):
                    break
                (size,) = struct.unpack_from(">Q", self.waiting, at + 8)
            limit = MAX_BOX_BYTES if kind == b"mdat" else MAX_HEADER_BYTES
            if not 8 <= size <= limit:
                raise PartsError("The parts of the video are not valid.")
            if at + size > len(self.waiting):
                break
            self.add_box(kind, bytes(self.waiting[at:at + size]), offset)
            at += size
        del self.waiting[:at]

    def add_box(self, kind, box, offset):
        if kind == b"ftyp":
            self.start_box = box
        elif kind == b"moov":
            data = self.start_box + box
            key = hashlib.sha256(data).digest()
            if key not in self.inits:
                self.inits[key] = Init(data)
            self.init = self.inits[key]
        elif kind == b"moof":
            if self.init is None:
                raise PartsError("The parts of the video are not valid.")
            self.moof = read_moof(box, self.init, offset)
        elif kind == b"mdat" and self.moof:
            start, end, moof = self.moof
            self.moof = None
            place = self.file.tell()
            self.file.write(moof + box)
            self.parts.append((start, end, self.init, place, len(moof) + len(box)))

    @property
    def kinds(self):
        return set().union(*(init.kinds for init in self.inits.values()))

    def seconds(self):
        return sum(end - start for start, end, *_ in self.parts)

    def choose(self, seconds):
        """Returns the parts to use, in order and without a missing time."""
        parts = sorted(self.parts, key=lambda part: part[0])
        chosen = []
        time = 0.0
        first = 0
        while True:
            while first < len(parts) and parts[first][1] <= time + NEAR / 2:
                first += 1
            if first == len(parts):
                break
            fitting = []
            for part in parts[first:]:
                if part[0] > time + NEAR:
                    break
                if part[1] > time + NEAR / 2:
                    fitting.append(part)
            exact = [part for part in fitting if part[0] >= time - NEAR]
            if fitting:
                # Later parts come later in the file, and have a better chance to be good.
                best = max(exact or fitting, key=lambda part: (part[2].height, part[3]))
            else:
                best = parts[first]
                if best[0] - time > MAX_GAP:
                    raise PartsError("Some parts of the video are missing.")
            chosen.append(best)
            time = best[1]
        if time < seconds - 2:
            raise PartsError("Some parts of the video are missing.")
        return chosen

    def write(self, chosen, folder, name):
        """Writes one file for each run of the same quality. Returns [(file, start, height)]."""
        runs = []
        output = None
        last = None
        for start, _, init, place, length in chosen:
            if init is not last:
                if output:
                    output.close()
                path = os.path.join(folder, "{}-{}.mp4".format(name, len(runs)))
                runs.append((path, start, init.height))
                output = open(path, "wb")
                output.write(init.data)
                last = init
            self.file.seek(place)
            output.write(self.file.read(length))
        if output:
            output.close()
        return runs


class Parts:
    """All parts of a video."""

    def __init__(self, folder):
        self.folder = folder
        self.tracks = {}

    def track(self, number):
        if type(number) is not int or not 0 <= number < 100:
            raise PartsError("The message is not valid.")
        if number not in self.tracks:
            self.tracks[number] = Track(os.path.join(self.folder, "track-{}".format(number)))
        return self.tracks[number]

    def write(self, seconds):
        """Returns the runs of the picture and the runs of the sound (or [])."""

        def longest(kind):
            tracks = [track for track in self.tracks.values() if kind in track.kinds]
            return max(tracks, key=Track.seconds, default=None)

        video, audio = longest(b"vide"), longest(b"soun")
        if video is None:
            raise PartsError("No video was saved from this page.")
        runs = video.write(video.choose(seconds), self.folder, "picture")
        if audio is None or audio is video:
            return runs, []
        return runs, audio.write(audio.choose(seconds), self.folder, "sound")
