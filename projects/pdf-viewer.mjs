// Renders a PDF into a scrollable window with PDF.js (self-hosted in /vendor/pdfjs).
// Markup: <div class="pdf-window" data-pdf="url"> ... </div>, followed by a fallback
// .slide-stack that stays visible only if the PDF cannot be rendered.
import * as pdfjsLib from "../vendor/pdfjs/pdf.min.mjs";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("../vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href;

async function mount(win) {
  const pagesEl = win.querySelector(".pdf-window__pages");
  const counter = win.querySelector(".pdf-window__counter");
  const fullBtn = win.querySelector(".pdf-window__full");
  const fallback = win.nextElementSibling?.classList.contains("slide-stack") ? win.nextElementSibling : null;

  const pdf = await pdfjsLib.getDocument(win.dataset.pdf).promise;
  const first = await pdf.getPage(1);
  const base = first.getViewport({ scale: 1 });
  const ratio = base.height / base.width;

  // One placeholder per page, sized now so the scrollbar is right before any drawing.
  const slots = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const slot = document.createElement("div");
    slot.className = "pdf-window__page";
    slot.style.aspectRatio = `${1 / ratio}`;
    slot.dataset.page = String(n);
    pagesEl.appendChild(slot);
    slots.push(slot);
  }

  const rendered = new Set();
  async function render(slot) {
    const n = Number(slot.dataset.page);
    if (rendered.has(n)) return;
    rendered.add(n);
    const page = await pdf.getPage(n);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const scale = (slot.clientWidth * dpr) / page.getViewport({ scale: 1 }).width;
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    canvas.setAttribute("aria-label", `Slide ${n}`);
    await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
    slot.appendChild(canvas);
  }

  // Draw pages as they come near the window's view; update the page counter.
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (e.isIntersecting) render(e.target);
      }
    },
    { root: pagesEl, rootMargin: "600px 0px" }
  );
  slots.forEach((s) => io.observe(s));

  const updateCounter = () => {
    const mid = pagesEl.scrollTop + pagesEl.clientHeight * 0.3;
    let current = 1;
    for (const s of slots) if (s.offsetTop <= mid) current = Number(s.dataset.page);
    if (pagesEl.scrollTop + pagesEl.clientHeight >= pagesEl.scrollHeight - 4) current = pdf.numPages;
    counter.textContent = `${current} / ${pdf.numPages}`;
  };
  pagesEl.addEventListener("scroll", updateCounter, { passive: true });

  fullBtn?.addEventListener("click", () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else win.requestFullscreen?.();
  });
  // Re-render at the new width after entering or leaving full screen.
  document.addEventListener("fullscreenchange", () => {
    rendered.clear();
    slots.forEach((s) => s.replaceChildren());
    slots.forEach((s) => {
      io.unobserve(s);
      io.observe(s);
    });
  });

  win.classList.add("is-ready");
  if (fallback) {
    fallback.hidden = true;
    fallback.style.display = "none"; // works even if an older cached stylesheet is in use
  }
  updateCounter(); // after the window is visible, so page positions are real
}

document.querySelectorAll(".pdf-window").forEach((win) => {
  mount(win).catch(() => win.classList.add("is-failed"));
});
