import { goal } from "/assets/js/site.js";

const byId = id => document.getElementById(`agent-${id}`);

const badges = {
  ready: ["Готово к проверке", "kabinet-status--new"],
  uncertain: ["Нужно ваше решение", "kabinet-status--payment"],
  other: ["Не заявка", ""],
  confirmed: ["Подтверждено", "kabinet-status--shipped"],
  rejected: ["Отклонено", ""],
  marked: ["Отмечено: не заявка", ""],
};

function element(tag, className = "", text = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function evidence(letter, width = null) {
  return [
    ["Покупатель", letter.buyer],
    ...(letter.items ?? []).flatMap(({ product, quantity }) => [
      ["Товар", product, width], ["Количество", quantity],
    ]),
    ["Срок", letter.deadline],
  ];
}

function verifyQuotes(letters) {
  for (const letter of letters) {
    const fields = evidence(letter).map(([, field]) => field);
    for (const field of [...fields, ...(letter.widths ?? [])].filter(Boolean)) {
      const { quote } = field;
      if (typeof quote !== "string" || !quote.trim() ||
          (!letter.body.includes(quote) && !letter.sender.includes(quote))) {
        throw new Error(`Не найдена цитата: ${letter.subject}`);
      }
    }
  }
}

function highlight(node, text, quotes) {
  const matches = [...new Set(quotes)].map(quote => ({ start: text.indexOf(quote), quote }));
  matches.sort((a, b) => a.start - b.start || b.quote.length - a.quote.length);
  const fragments = [];
  let offset = 0;
  for (const { start, quote } of matches) {
    if (start < offset) continue; // Цитата может относиться к другому полю или перекрываться.
    fragments.push(text.slice(offset, start), element("mark", "", quote));
    offset = start + quote.length;
  }
  node.replaceChildren(...fragments, text.slice(offset));
}

function logEntry({ author, time, message }) {
  const entry = element("li");
  const meta = element("div", "demo-agent-meta small muted");
  meta.append(element("strong", "", author));
  if (time) meta.append(element("time", "", time));
  entry.append(meta, element("p", "", message));
  return entry;
}

function tableCell(label, value) {
  const cell = element("td");
  cell.setAttribute("role", "cell");
  const caption = element("span", "kabinet-cell-label", label);
  caption.setAttribute("aria-hidden", "true");
  cell.append(caption, element("span", "", value));
  return cell;
}

function mount({ letters, signature, journal }) {
  const title = byId("letter-title");
  const reply = byId("draft");
  const confirm = byId("confirm");
  const reject = byId("reject");
  const agree = byId("agree");
  const hint = byId("hint");
  const widthField = byId("width");
  const history = byId("journal");
  const table = byId("table");
  const tbody = byId("rows");
  const columns = Array.from(table.tHead.rows[0].cells, cell => cell.textContent);
  let states;
  let current = 0;

  const inbox = letters.map((letter, index) => {
    const item = element("li");
    const button = element("button", "demo-agent-letter-choice");
    button.type = "button";
    const meta = element("span", "demo-agent-meta small muted");
    meta.append(element("span", "", letter.sender), element("time", "", letter.time));
    const badge = element("span");
    button.append(meta, element("strong", "", letter.subject), badge);
    button.addEventListener("click", () => {
      openLetter(index);
      title.focus();
    });
    item.append(button);
    byId("inbox").append(item);
    return { button, badge };
  });

  function preparedDraft(letter, width) {
    const draft = width ? letter.draft.replace("{ширина}", width.value) : letter.draft;
    return `${draft}\n\n${signature}`;
  }

  function renderInbox() {
    states.forEach(({ letter, result }, index) => {
      const initial = letter.reason ? "uncertain" : letter.kind === "other" ? "other" : "ready";
      const [text, style] = badges[result || initial];
      const { badge } = inbox[index];
      badge.className = `small kabinet-status ${style}`;
      badge.textContent = text;
    });
    const outstanding = states.filter(state => !state.result).length;
    byId("summary").textContent = `Не просмотрено: ${outstanding} из ${letters.length}`;
  }

  function renderEvidence({ letter, width }) {
    const quotes = [];
    const fields = letter.kind === "other" ? [] : evidence(letter, width);
    const pairs = fields.map(([label, field, choice]) => {
      const row = element("div");
      const value = choice ? `${field.value}, ${choice.value}` : field?.value ?? "нет в письме";
      const detail = element("dd", "", value);
      for (const { quote } of [field, choice].filter(Boolean)) {
        quotes.push(quote);
        detail.append(element("p", "small muted", `Цитата: „${quote}“`));
      }
      row.append(element("dt", "", label), detail);
      return row;
    });
    byId("evidence").replaceChildren(...pairs);
    highlight(byId("sender"), letter.sender, quotes);
    highlight(byId("body"), letter.body, quotes);
  }

  function renderControls(state) {
    const needsWidth = Boolean(state.letter.widths && !state.width);
    const needsPrice = state.letter.kind === "question" &&
      (!state.draft.trim() || state.draft.includes("[") || state.draft.includes("]"));
    const decided = Boolean(state.result);
    let message = "";
    if (!decided && needsWidth) message = "Выберите ширину";
    if (!decided && needsPrice) message = "Замените [цена и скидка] в черновике";
    if (hint.textContent !== message) hint.textContent = message;
    reply.disabled = needsWidth;
    reply.readOnly = decided;
    confirm.disabled = decided || needsWidth || needsPrice;
    reject.disabled = decided;
    agree.disabled = decided;
    widthField.disabled = decided;
    byId("actions").hidden = decided;
    byId("send-note").hidden = state.result !== "confirmed";
  }

  function appendLog(message) {
    history.append(logEntry({ author: "Вы", message }));
  }

  function selectWidth(state, width) {
    const prepared = preparedDraft(state.letter, width);
    state.draft = state.width ? state.draft.replace(state.width.value, width.value) : prepared;
    state.width = width;
    state.prepared = prepared;
    reply.value = state.draft;
    appendLog(`${state.letter.buyer.value}: выбрано ${width.value}.`);
    renderEvidence(state);
    renderControls(state);
  }

  function openLetter(index) {
    inbox[current].button.setAttribute("aria-pressed", "false");
    current = index;
    inbox[current].button.setAttribute("aria-pressed", "true");
    const state = states[current];
    const { letter } = state;
    const isOther = letter.kind === "other";
    title.textContent = letter.subject;
    byId("role").textContent = letter.role;
    byId("time").textContent = letter.time;
    byId("review").hidden = isOther;
    byId("other").hidden = !isOther;
    byId("other-note").textContent = letter.note ?? "";
    byId("uncertainty").hidden = !letter.reason;
    byId("reason").textContent = letter.reason ?? "";
    widthField.hidden = !letter.widths;
    byId("width-options").replaceChildren(...(letter.widths ?? []).map(width => {
      const label = element("label");
      const input = element("input");
      input.type = "radio";
      input.name = "agent-width";
      input.value = width.value;
      input.checked = state.width === width;
      input.addEventListener("change", () => selectWidth(state, width));
      label.append(input, width.value);
      return label;
    }));
    reply.value = state.draft;
    renderEvidence(state);
    renderControls(state);
  }

  function renderTable() {
    table.hidden = !tbody.childElementCount;
    byId("empty").hidden = !table.hidden;
  }

  function decide(result, message) {
    const state = states[current];
    state.result = result;
    appendLog(message);
    renderInbox();
    renderControls(state);
  }

  reply.addEventListener("input", () => {
    const state = states[current];
    state.draft = reply.value;
    renderControls(state);
  });

  confirm.addEventListener("click", () => {
    const { letter, width, draft, prepared } = states[current];
    const items = letter.kind === "order" ? letter.items : [];
    for (const { product, quantity } of items) {
      const row = element("tr");
      row.setAttribute("role", "row");
      const name = width ? `${product.value}, ${width.value}` : product.value;
      const values = [letter.buyer.value, name, quantity.value, letter.deadline?.value ?? "", "Вы"];
      row.append(...values.map((value, index) => tableCell(columns[index], value)));
      tbody.append(row);
    }
    renderTable();
    const verb = draft === prepared ? "ответ подтверждён" : "черновик исправлен и подтверждён";
    const count = items.length ? `, строк в таблице: ${items.length}` : "";
    decide("confirmed", `${letter.buyer.value}: ${verb}${count}.`);
  });

  reject.addEventListener("click", () => {
    decide("rejected", `${states[current].letter.buyer.value}: отклонено.`);
  });
  agree.addEventListener("click", () => {
    decide("marked", states[current].letter.acknowledgement);
  });

  function reset() {
    states = letters.map(letter => {
      const prepared = !letter.draft || letter.widths ? "" : preparedDraft(letter);
      return { letter, width: null, prepared, draft: prepared, result: "" };
    });
    tbody.replaceChildren();
    history.replaceChildren(...journal.map(logEntry));
    renderTable();
    openLetter(0);
    renderInbox();
  }

  byId("reset").addEventListener("click", reset);
  reset();
  byId("app").hidden = false;
}

async function load() {
  const response = await fetch("/assets/demo/pisma.json");
  if (!response.ok) throw new Error(`Не удалось загрузить pisma.json: HTTP ${response.status}`);
  const data = await response.json();
  verifyQuotes(data.letters);
  mount(data);
}

goal("demo_open");
load().catch(error => {
  console.error(error);
  byId("load-error").hidden = false;
});
