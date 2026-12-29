// Writes encoded video frames as a Matroska file, one piece at a time, with the
// time of each frame. It runs in the page, before record-page.js.
globalThis.browserBullMkv = (() => {
  const text = (value) => new TextEncoder().encode(value);

  function number(value) {
    const bytes = [];
    do bytes.unshift(value % 256);
    while ((value = Math.floor(value / 256)) > 0);
    return new Uint8Array(bytes);
  }

  function join(parts) {
    const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let at = 0;
    for (const part of parts) {
      all.set(part, at);
      at += part.length;
    }
    return all;
  }

  // One element: its id, its size in 8 bytes, and its content.
  function element(id, ...content) {
    const body = join(content);
    const size = new Uint8Array(8);
    new DataView(size.buffer).setUint32(4, body.length);
    new DataView(size.buffer).setUint32(0, 0x01000000 + Math.floor(body.length / 2 ** 32));
    return join([number(id), size, body]);
  }

  const UNKNOWN_SIZE = new Uint8Array([0x01, 255, 255, 255, 255, 255, 255, 255]);

  // The start of the file. avcC is the description that the H.264 encoder gives.
  function header({ width, height, avcC }) {
    return join([
      element(
        0x1a45dfa3,
        element(0x4286, number(1)),
        element(0x42f7, number(1)),
        element(0x42f2, number(4)),
        element(0x42f3, number(8)),
        element(0x4282, text("matroska")),
        element(0x4287, number(4)),
        element(0x4285, number(2)),
      ),
      number(0x18538067),
      UNKNOWN_SIZE,
      element(
        0x1549a966,
        element(0x2ad7b1, number(1000)), // Times are in microseconds.
        element(0x4d80, text("Enhanced Browser")),
        element(0x5741, text("Enhanced Browser")),
      ),
      element(
        0x1654ae6b,
        element(
          0xae,
          element(0xd7, number(1)),
          element(0x73c5, number(1)),
          element(0x83, number(1)),
          element(0x86, text("V_MPEG4/ISO/AVC")),
          element(0x63a2, avcC),
          element(0xe0, element(0xb0, number(width)), element(0xba, number(height))),
        ),
      ),
    ]);
  }

  // One frame. Each frame has its own cluster, which keeps this simple.
  function frame({ microseconds, isKey, data }) {
    const block = join([new Uint8Array([0x81, 0, 0, isKey ? 0x80 : 0]), data]);
    return element(0x1f43b675, element(0xe7, number(microseconds)), element(0xa3, block));
  }

  return { header, frame };
})();
