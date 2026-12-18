import { goal, sourceLabel } from "/assets/js/site.js";

const packages = new Map([
  ["dokumenty", "Документы"],
  ["agent", "Агент под одну рутину"],
  ["kabinet", "Кабинет под один процесс"],
]);
const packageName = packages.get(new URLSearchParams(window.location.search).get("paket"));

const application = document.querySelector("#application");
const { telegram, email, subject } = application.dataset;
const fields = [...application.querySelectorAll("textarea")];
const preview = document.querySelector("#message-preview");
const sendTelegram = document.querySelector("#send-tg");
const sendMail = document.querySelector("#send-mail");
const copy = document.querySelector("#copy-text");
const emptyHint = document.querySelector("#empty-hint");
const copyFeedback = document.querySelector("#copy-feedback");
const copyLabel = copy.textContent;
let started = false;
let copyTimer;

function renderMessage() {
  const answers = fields
    .filter((field) => field.value.trim())
    .map((field) => `${field.labels[0].textContent}\n${field.value}`);
  const parts = packageName ? [`Пакет: ${packageName}`] : [];
  parts.push(...answers, `Источник: ${sourceLabel()}`);
  const message = parts.join("\n\n");
  preview.textContent = message;

  const empty = answers.length === 0;
  if (empty) {
    sendTelegram.removeAttribute("href");
    sendMail.removeAttribute("href");
  } else {
    sendTelegram.href = `https://t.me/${telegram}?text=${encodeURIComponent(message)}`;
    const mailBody = encodeURIComponent(message.replaceAll("\n", "\r\n"));
    sendMail.href = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${mailBody}`;
  }
  sendTelegram.setAttribute("aria-disabled", String(empty));
  sendMail.setAttribute("aria-disabled", String(empty));
  copy.disabled = empty;
  emptyHint.hidden = !empty;
}

function resizeField(field) {
  field.style.height = "auto";
  const borders = field.offsetHeight - field.clientHeight;
  field.style.height = `${field.scrollHeight + borders}px`;
}

for (const field of fields) {
  field.addEventListener("input", () => {
    if (!started) {
      started = true;
      goal("zayavka_start");
    }
    copyFeedback.textContent = "";
    copy.textContent = copyLabel;
    resizeField(field);
    renderMessage();
  });
}

sendTelegram.addEventListener("click", () => {
  if (sendTelegram.hasAttribute("href")) {
    goal("send_tg");
  }
});

sendMail.addEventListener("click", () => {
  if (sendMail.hasAttribute("href")) {
    goal("send_mail");
  }
});

copy.addEventListener("click", async () => {
  goal("copy_text");
  clearTimeout(copyTimer);
  copy.textContent = copyLabel;
  copyFeedback.textContent = "";
  const message = preview.textContent;
  try {
    await navigator.clipboard.writeText(message);
  } catch {
    preview.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(preview);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    copyFeedback.textContent = copyFeedback.dataset.fallback;
    return;
  }
  if (message === preview.textContent) {
    copy.textContent = copy.dataset.copied;
    copyTimer = setTimeout(() => {
      copy.textContent = copyLabel;
    }, 2000);
  }
});

function refresh() {
  fields.forEach(resizeField);
  renderMessage();
}

application.hidden = false;
refresh();
window.addEventListener("pageshow", refresh);
window.addEventListener("resize", () => fields.forEach(resizeField));
