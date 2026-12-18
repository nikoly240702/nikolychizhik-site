const allowedTags = {
  k: ["fl", "fr", "tg", "vk", "st"],
  s: ["opt", "ag", "uch"],
};
const query = new URLSearchParams(window.location.search);
const entryTags = {};
let storage;
export { storage as tabStorage };

try {
  storage = window.sessionStorage;
} catch {
  // Браузер может запретить доступ к хранилищу.
}

for (const [name, allowed] of Object.entries(allowedTags)) {
  let value = query.get(name);
  if (name === "s" && !allowed.includes(value)) {
    value = document.body.dataset.segment;
  }
  if (allowed.includes(value)) {
    entryTags[name] = value;
    try {
      storage?.setItem(name, value);
    } catch {
      storage = null;
    }
  }
}

export function sourceLabel() {
  const tags = [];
  for (const [name, allowed] of Object.entries(allowedTags)) {
    let value = entryTags[name];
    try {
      value = storage?.getItem(name) ?? value;
    } catch {
      // Используем метку из адреса текущей страницы.
    }
    if (allowed.includes(value)) {
      tags.push(value);
    }
  }
  return tags.join("-") || "сайт";
}

const metrikaId = Number(document.querySelector('meta[name="metrika-id"]')?.content);

export function goal(name) {
  if (metrikaId && typeof window.ym === "function") {
    window.ym(metrikaId, "reachGoal", name);
  }
}

if (document.body.hasAttribute("data-package")) {
  goal("paket_view");
}

const metrikaNote = document.querySelector("[data-metrika-note]");
if (metrikaId && metrikaNote) {
  metrikaNote.hidden = false;
}
