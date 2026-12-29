const overlay = document.getElementById("overlay");

chrome.runtime.connect().onMessage.addListener(({ now }) => {
  if (now) document.getElementById("now").textContent = now;
});

chrome.storage.local.get("overlay").then((saved) => {
  overlay.checked = saved.overlay ?? true;
});
overlay.addEventListener("change", () => {
  chrome.storage.local.set({ overlay: overlay.checked });
});
