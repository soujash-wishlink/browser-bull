// The jobs of the hidden page. See hidden.js.
import { fitScale } from "./picture.js";

let canvas = null; // The screenshot that is being joined.
let context = null;
let picture = null; // The finished one.
let scale = 1;

const jobs = {
  copy({ html, text }) {
    document.addEventListener(
      "copy",
      (event) => {
        if (html) event.clipboardData.setData("text/html", html);
        event.clipboardData.setData("text/plain", text);
        event.preventDefault();
      },
      { once: true },
    );
    if (!document.execCommand("copy")) throw new Error("The clipboard refused the text");
  },

  // Draws one part of a screenshot. The sizes are in CSS pixels of the page.
  async part({ image, first, view, area, top, width, height }) {
    const bitmap = await createImageBitmap(await (await fetch(image)).blob());
    const density = bitmap.width / view; // More than 1 on a Retina screen.
    if (first) {
      scale = density * fitScale(width * density, height * density);
      canvas = new OffscreenCanvas(Math.round(width * scale), Math.round(height * scale));
      context = canvas.getContext("2d");
    }
    context.drawImage(
      bitmap,
      area.left * density,
      area.top * density,
      width * density,
      area.height * density,
      0,
      Math.round(top * scale),
      canvas.width,
      Math.round(area.height * scale),
    );
    bitmap.close();
  },

  async finish() {
    picture = await canvas.convertToBlob({ type: "image/png" });
    canvas = context = null;
    return { url: URL.createObjectURL(picture), size: picture.size };
  },

  // A part of the finished picture as text, for a page. See copy-picture.js.
  async piece({ from, to }) {
    const reader = new FileReader();
    reader.readAsDataURL(picture.slice(from, to));
    await new Promise((resolve) => (reader.onloadend = resolve));
    return reader.result.split(",")[1];
  },
};

chrome.runtime.onMessage.addListener(({ job, data }, sender, reply) => {
  if (!jobs[job]) return false;
  (async () => jobs[job](data))().then(
    (result) => reply({ result }),
    (error) => reply({ error: String(error?.message ?? error) }),
  );
  return true;
});
