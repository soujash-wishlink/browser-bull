// Runs in the page before its own scripts, only while Enhanced Browser gets a video from
// the player. It keeps a copy of the parts that the player gives to Chrome, and sends
// them to parts-page.js. See parts.js.
(() => {
  const NAME = "browser-bull-parts";
  const tracks = []; // { source, buffer, type }
  const ids = new WeakMap(); // SourceBuffer to its number in tracks.
  const sources = new WeakMap(); // Object to its address, for MediaSource.
  let waiting = []; // Messages before parts-page.js connects.
  let port = null;

  const send = (message, transfer = []) => {
    if (port) port.postMessage(message, transfer);
    else waiting.push(message);
  };

  // Wraps a method. The page gets the same result and the same errors.
  function after(prototype, name, listener) {
    const original = prototype[name];
    prototype[name] = {
      [name](...args) {
        const result = original.apply(this, args);
        try {
          listener.call(this, result, ...args);
        } catch (error) {
          console.log("Enhanced Browser missed a part:", error);
        }
        return result;
      },
    }[name];
  }

  after(MediaSource.prototype, "addSourceBuffer", function (buffer, type) {
    ids.set(buffer, tracks.length);
    tracks.push({ source: this, buffer });
    send({ track: tracks.length - 1, type });
  });
  after(SourceBuffer.prototype, "changeType", function (result, type) {
    send({ track: ids.get(this), type });
  });
  after(SourceBuffer.prototype, "abort", function () {
    send({ track: ids.get(this), reset: true });
  });
  after(SourceBuffer.prototype, "appendBuffer", function (result, data) {
    const view = ArrayBuffer.isView(data)
      ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
      : new Uint8Array(data);
    const bytes = view.slice().buffer;
    const track = ids.get(this);
    const address = sources.get(tracks[track].source);
    send({ track, offset: this.timestampOffset, address, bytes }, [bytes]);
  });
  after(URL, "createObjectURL", (address, object) => {
    if (object instanceof MediaSource) sources.set(object, address);
  });

  // Empties the player's memory, so that it loads the start again in a better quality.
  async function empty() {
    for (const { source, buffer } of tracks) {
      if (source.readyState === "closed" || ![...source.sourceBuffers].includes(buffer)) continue;
      while (buffer.updating) await new Promise((resolve) => setTimeout(resolve, 5));
      const done = new Promise((resolve) => buffer.addEventListener("updateend", resolve, { once: true }));
      buffer.remove(0, Infinity);
      await done;
    }
  }

  addEventListener("message", function connect({ source, data, ports }) {
    if (source !== window || data !== NAME || !ports[0]) return;
    removeEventListener("message", connect);
    port = ports[0];
    port.onmessage = () => empty().finally(() => send({ emptied: true }));
    for (const message of waiting) send(message, message.bytes ? [message.bytes] : []);
    waiting = [];
  });
})();
