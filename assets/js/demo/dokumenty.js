import { goal, tabStorage } from "../site.js";
import { formatItemName, VAT_RATE } from "./money.js";
import { createDocuments } from "./documents.js";
import { makeContractDocx } from "./docx.js";
import { makeInvoicePdf } from "./pdf.js";
import { readCabinetDeal } from "./kabinet-model.js";

const DEFAULT_DEAL = 17;
const MAX_QUANTITY = 9999;
const byId = id => document.getElementById(id);

function element(tag, className = "", text = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function previewTable(rows, { headers, numeric = [] } = {}) {
  const table = element("table", headers ? "doc__items" : "doc__bank");
  function addRow(parent, cells, heading = false) {
    const row = parent.insertRow();
    cells.forEach((text, index) => {
      const cell = element(heading ? "th" : "td", numeric.includes(index) ? "r" : "", text);
      if (heading) cell.scope = "col";
      row.append(cell);
    });
  }
  if (headers) addRow(table.createTHead(), headers, true);
  const body = table.createTBody();
  rows.forEach(row => addRow(body, row));
  return table;
}

function renderPreview(paper, model) {
  const page = element("div", "doc__page");
  const stamp = element("div", "doc__stamp", model.watermark);
  stamp.setAttribute("aria-hidden", "true");
  if (model.bankRows) {
    page.append(element("p", "", model.bankOwner), previewTable(model.bankRows));
  }
  const title = element("h3", "doc__title", model.title);
  title.id = "demo-paper-title";
  page.append(title);
  if (model.placeDate) {
    const line = element("div", "doc__row");
    line.append(...model.placeDate.map(text => element("span", "", text)));
    page.append(line, element("p", "", model.introduction));
  } else {
    page.append(...[...model.parties, model.basis].map(text => element("p", "", text)));
  }

  page.append(previewTable(model.table.rows, model.table));
  const totals = element("div", "doc__totals");
  model.totals.forEach((line, index) => {
    const emphasize = model.summary ? index === model.totals.length - 1 : index === 0;
    totals.append(element("div", emphasize ? "doc__emphasis" : "", line));
  });
  page.append(totals);
  if (model.summary) page.append(element("p", "", model.summary));
  page.append(element("p", "doc__emphasis", model.words));
  if (model.payment) page.append(element("p", "", model.payment));
  if (model.signaturesTitle) page.append(element("p", "doc__emphasis", model.signaturesTitle));
  const signs = element("div", "doc__sign");
  for (const signature of model.signatures) {
    const party = element("div", "doc__party");
    party.append(
      element("p", "doc__emphasis", signature.label),
      ...(signature.details ?? []).map(text => element("p", "", text)),
      element("p", "doc__signature", signature.line)
    );
    signs.append(party);
  }
  page.append(signs);
  paper.replaceChildren(stamp, page);
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function mount({ seller, buyers, deals }) {
  const requested = new URLSearchParams(location.search).get("zayavka");
  const incoming = requested === null ? null : readCabinetDeal(tabStorage, requested, buyers);
  if (incoming) {
    const back = byId("demo-back-to-cabinet");
    back.hash = `zayavka-${incoming.number}`;
    back.hidden = false;
  } else if (requested !== null) {
    byId("demo-missing-order").hidden = false;
  }
  const quantities = byId("demo-quantities");
  const quantityError = byId("demo-quantity-error");
  const originalQuantityError = quantityError.textContent;
  const paper = byId("demo-paper");
  const withVat = byId("demo-with-vat");
  const noVat = byId("demo-no-vat");
  const docxButton = byId("demo-docx");
  const pdfButton = byId("demo-pdf");
  const downloadError = byId("demo-download-error");
  const switches = [...document.querySelectorAll("[data-preview]")];
  const originalQuantities = deal => deal.items.map(item => item.quantity);
  let active;
  let kind = "contract";
  let pdfPending = false;

  byId("demo-rate").textContent = `НДС ${VAT_RATE}\u00a0%`;
  const entries = (incoming ? [incoming, ...deals] : deals).map(deal => {
    const buyer = buyers[deal.buyer];
    const model = createDocuments(seller, buyer, deal);
    const row = element("tr", "demo-deal");
    row.dataset.dealNumber = deal.number;
    row.setAttribute("role", "row");
    const sequence = element("td", "demo-deal__number", String(deal.number));
    const buyerCell = element("td", "demo-deal__buyer");
    const date = element("td", "demo-deal__date", model.date.short);
    const amount = element("td", "demo-deal__amount", `${model.totalText}\u00a0₽`);
    amount.dataset.dealTotal = "";
    const choice = element("button", "demo-deal__choice", buyer.name);
    choice.type = "button";
    choice.setAttribute("aria-pressed", "false");
    buyerCell.append(choice);
    if (deal === incoming) buyerCell.append(element("span", "demo-from-cabinet small", "из кабинета"));
    const cells = [sequence, buyerCell, date, amount];
    for (const cell of cells) cell.setAttribute("role", "cell");
    row.append(...cells);
    const entry = { deal, buyer, amount, row, choice, model, quantities: originalQuantities(deal) };
    row.addEventListener("click", () => {
      if (active !== entry) showDeal(entry);
    });
    return entry;
  });
  byId("demo-deals").append(...entries.map(entry => entry.row));

  function updateModel(entry) {
    entry.model = createDocuments(seller, entry.buyer, entry.deal, {
      quantities: entry.quantities,
      withVat: withVat.checked,
    });
    entry.amount.textContent = `${entry.model.totalText}\u00a0₽`;
  }

  function showPreview() {
    for (const button of switches) {
      button.setAttribute("aria-pressed", String(button.dataset.preview === kind));
    }
    renderPreview(paper, active.model[kind]);
  }

  function syncActions() {
    const field = quantities.querySelector("input:invalid");
    const invalid = Boolean(field);
    if (invalid && active.deal === incoming) {
      quantityError.textContent = field.validity.customError ? field.validationMessage
        : `Введите целое количество от 1 до ${Number(field.max).toLocaleString("ru")}.`;
    } else {
      quantityError.textContent = originalQuantityError;
    }
    quantityError.hidden = !invalid;
    docxButton.disabled = invalid;
    pdfButton.disabled = invalid || pdfPending;
  }

  function showDeal(entry) {
    active = entry;
    for (const deal of entries) {
      deal.row.classList.toggle("is-picked", deal === active);
      deal.choice.setAttribute("aria-pressed", String(deal === active));
    }
    updateModel(entry);
    quantities.replaceChildren(...entry.model.items.map((item, index) => {
      const label = element("label", "demo-quantity");
      const field = document.createElement("input");
      field.type = "number";
      field.min = "1";
      const fromCabinet = entry.deal === incoming;
      field.max = String(fromCabinet ? Math.max(MAX_QUANTITY, entry.deal.items[index].quantity) : MAX_QUANTITY);
      field.step = "1";
      field.value = item.quantity;
      field.required = true;
      field.inputMode = "numeric";
      field.setAttribute("aria-describedby", quantityError.id);
      field.addEventListener("input", () => {
        field.setCustomValidity("");
        if (fromCabinet && field.validity.valid) {
          const total = entry.deal.items.reduce((sum, line, position) => {
            const count = position === index ? field.valueAsNumber : entry.quantities[position];
            return sum + count * line.priceKopecks;
          }, 0);
          if (!Number.isSafeInteger(total)) field.setCustomValidity("Уменьшите количество. Сумма слишком большая.");
        }
        field.setAttribute("aria-invalid", String(!field.validity.valid));
        if (field.validity.valid) {
          entry.quantities[index] = field.valueAsNumber;
          updateModel(entry);
          showPreview();
        }
        downloadError.hidden = true;
        syncActions();
      });
      label.append(element("span", "", formatItemName(item.name)), field);
      return label;
    }));
    showPreview();
    downloadError.hidden = true;
    syncActions();
  }

  function reset() {
    noVat.checked = true;
    kind = "contract";
    for (const entry of entries) {
      entry.quantities = originalQuantities(entry.deal);
      updateModel(entry);
    }
    showDeal(entries.find(entry => entry.deal.number === (incoming?.number ?? DEFAULT_DEAL)));
  }

  async function save(kind) {
    const { deal, model } = active;
    downloadError.hidden = true;
    const isPdf = kind === "invoice";
    if (isPdf) pdfPending = true;
    syncActions();
    try {
      if (isPdf) {
        downloadBlob(await makeInvoicePdf(model.invoice), `schet-${deal.number}.pdf`);
      } else {
        downloadBlob(makeContractDocx(model.contract), `dogovor-${deal.number}.docx`);
      }
    } catch (error) {
      console.error(error);
      downloadError.hidden = false;
    } finally {
      if (isPdf) pdfPending = false;
      syncActions();
    }
  }

  for (const button of switches) {
    button.addEventListener("click", () => {
      kind = button.dataset.preview;
      showPreview();
    });
  }
  for (const option of [withVat, noVat]) {
    option.addEventListener("change", () => {
      updateModel(active);
      showPreview();
    });
  }
  byId("demo-reset").addEventListener("click", reset);
  docxButton.addEventListener("click", () => save("contract"));
  pdfButton.addEventListener("click", () => save("invoice"));
  reset();
  byId("demo-app").hidden = false;
}

async function start() {
  const response = await fetch("/assets/demo/sdelki.json");
  if (!response.ok) throw new Error(`Не удалось загрузить сделки: HTTP ${response.status}`);
  mount(await response.json());
}

goal("demo_open");
start().catch(error => {
  console.error(error);
  byId("demo-load-error").hidden = false;
});
