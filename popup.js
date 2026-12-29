const overlay = document.getElementById("overlay");

chrome.runtime.connect().onMessage.addListener((text) => {
  document.getElementById("now").textContent = text;
});

chrome.storage.local.get("overlay").then((saved) => {
  overlay.checked = saved.overlay ?? true;
});
overlay.addEventListener("change", () => {
  chrome.storage.local.set({ overlay: overlay.checked });
});
