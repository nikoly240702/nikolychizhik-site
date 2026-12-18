import { goal, tabStorage } from "../site.js";
import { formatDate, formatItemName, formatRubles as rubles } from "./money.js";
import {
  STATUSES, initialOrders, readOrders, saveOrders, resetStorage,
  currentStatus, filterOrders, orderAmount, changeStatus, addComment, createOrder, weekReport,
  orderDeal, saveCabinetDeal,
} from "./kabinet-model.js";
import { bindBoardDrag } from "./kabinet-drag.js";

const statusLabels = {
  new: "Новая", work: "В работе", payment: "Ждём оплату", shipped: "Отгружена", closed: "Закрыта",
};
const columnLabels = {
  new: "Новые", work: "В работе", payment: "Ждём оплату", shipped: "Отгружено", closed: "Закрыто",
};
const byId = id => document.getElementById(id);
const orderHash = number => `#zayavka-${number}`;

function element(tag, className = "", text = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function orderLink(number, text, className = "") {
  const link = element("a", className, text);
  link.href = orderHash(number);
  return link;
}

function labelledNumber(label, value) {
  const cell = element("td", "kabinet-numeric");
  cell.setAttribute("role", "cell");
  const title = element("span", "kabinet-cell-label", label);
  title.setAttribute("aria-hidden", "true");
  cell.append(title, value);
  return cell;
}

function presentDateRange(start, end) {
  const first = formatDate(start).long.slice(0, -3);
  const last = formatDate(end).long.slice(0, -3);
  if (start.slice(0, 7) === end.slice(0, 7)) return `${Number(start.slice(-2))}–${last}`;
  if (start.slice(0, 4) === end.slice(0, 4)) return `${first.slice(0, -5)} – ${last}`;
  return `${first} – ${last}`;
}

function orderNoun(count) {
  const lastTwo = count % 100;
  const last = count % 10;
  if (lastTwo >= 11 && lastTwo <= 14) return "заявок";
  if (last === 1) return "заявка";
  return last >= 2 && last <= 4 ? "заявки" : "заявок";
}

function mount(seed, buyers) {
  const { managers, catalog } = seed;
  const app = byId("kabinet-app");
  const screens = app.querySelectorAll(".kabinet-screen");
  const filters = {
    status: byId("kabinet-filter-status"),
    buyer: byId("kabinet-filter-buyer"),
    manager: byId("kabinet-filter-manager"),
    search: byId("kabinet-search"),
  };
  const newForm = byId("kabinet-new-form");
  const newBuyer = byId("kabinet-new-buyer");
  const newManager = byId("kabinet-new-manager");
  const newItem = byId("kabinet-new-item");
  const quantity = byId("kabinet-quantity");
  const statusField = byId("kabinet-status");
  const board = byId("kabinet-board");
  const table = byId("kabinet-orders");
  const ordersBody = byId("kabinet-orders-body");
  const commentForm = byId("kabinet-comment-form");
  const docsLink = byId("kabinet-docs");
  const cancel = byId("kabinet-cancel");
  const initial = initialOrders(seed, new Date());
  let orders = readOrders(tabStorage, initial, buyers, seed);
  let openedOrder;
  let previousHash;

  function appendOptions(field, options) {
    field.append(...options.map(([value, label]) => new Option(label, value)));
  }

  const buyerOptions = Object.entries(buyers).map(([key, buyer]) => [key, buyer.name]);
  for (const field of [filters.buyer, newBuyer]) appendOptions(field, buyerOptions);
  for (const field of [filters.manager, newManager]) appendOptions(field, Object.entries(managers));
  for (const field of [filters.status, statusField]) appendOptions(field, Object.entries(statusLabels));
  appendOptions(newItem, catalog.map((item, index) => [String(index), formatItemName(item.name)]));

  function renderList() {
    const query = Object.fromEntries(Object.entries(filters).map(([key, field]) => [key, field.value]));
    const entries = filterOrders(orders, buyers, query);
    byId("kabinet-found").textContent = `Найдено: ${entries.length}`;
    byId("kabinet-empty").hidden = entries.length !== 0;
    table.hidden = entries.length === 0;
    ordersBody.replaceChildren(...entries.map(order => {
      const buyer = buyers[order.buyer].name;
      const status = currentStatus(order);
      const row = element("tr", "kabinet-order-row");
      row.dataset.orderNumber = order.number;
      row.setAttribute("role", "row");
      const buyerCell = element("td", "kabinet-buyer");
      const link = orderLink(order.number, buyer);
      link.setAttribute("aria-label", `${buyer}, заявка №\u00a0${order.number}`);
      buyerCell.append(link);
      const statusCell = element("td", "kabinet-order-status");
      statusCell.append(element("span", `kabinet-status kabinet-status--${status}`, statusLabels[status]));
      row.append(
        element("td", "kabinet-number", String(order.number)),
        element("td", "kabinet-date", formatDate(order.date).short),
        buyerCell,
        element("td", "kabinet-amount kabinet-numeric", rubles(orderAmount(order))),
        statusCell,
        element("td", "kabinet-manager", managers[order.manager]),
      );
      for (const cell of row.cells) cell.setAttribute("role", "cell");
      return row;
    }));
  }

  const columns = new Map(STATUSES.map(status => {
    const column = element("section", "kabinet-column");
    column.dataset.column = status;
    const title = element("h3", "", columnLabels[status]);
    const count = element("span");
    count.dataset.columnCount = "";
    title.append(count);
    const cards = element("div", "kabinet-board-items");
    column.append(title, cards);
    board.append(column);
    return [status, { count, cards }];
  }));

  function renderBoard() {
    const byStatus = new Map(STATUSES.map(status => [status, []]));
    for (const order of filterOrders(orders, buyers)) {
      const buyer = buyers[order.buyer].name;
      const card = orderLink(order.number, "", "kabinet-board-card");
      card.dataset.number = order.number;
      card.draggable = false;
      card.setAttribute("aria-label", `${buyer}, заявка №\u00a0${order.number}`);
      const meta = element("span", "kabinet-card-meta");
      meta.append(element("span", "", `№\u00a0${order.number}`), element("b", "", rubles(orderAmount(order))));
      card.append(element("b", "", buyer), meta, element("span", "muted", managers[order.manager]));
      byStatus.get(currentStatus(order)).push(card);
    }
    for (const [status, { count, cards }] of columns) {
      const entries = byStatus.get(status);
      count.textContent = entries.length;
      cards.replaceChildren(...entries);
    }
  }

  function renderReport() {
    const report = weekReport(orders, managers, new Date());
    byId("kabinet-period").textContent = presentDateRange(report.start, report.end);
    for (const key of ["created", "shipped", "closed", "payment"]) {
      const { count, amount } = report[key];
      const countNumber = element("b", "", String(count));
      countNumber.dataset.reportCount = "";
      const countText = element("span");
      countText.append(countNumber, `\u00a0${orderNoun(count)}`);
      const money = element("span", "", rubles(amount));
      money.dataset.reportAmount = "";
      byId("otchet").querySelector(`[data-report="${key}"] dd`).replaceChildren(countText, money);
    }
    byId("kabinet-inactive-empty").hidden = report.inactive.length > 0;
    byId("kabinet-inactive").replaceChildren(...report.inactive.map(({ number, buyer }) => {
      const row = element("li");
      row.append(orderLink(number, `№\u00a0${number}`), ` — ${buyers[buyer].name}`);
      return row;
    }));
    byId("kabinet-managers").replaceChildren(...report.managers.map(row => {
      const tr = element("tr");
      tr.setAttribute("role", "row");
      const manager = element("th", "", managers[row.key]);
      manager.scope = "row";
      manager.setAttribute("role", "rowheader");
      tr.append(
        manager,
        labelledNumber("Создано", String(row.created)),
        labelledNumber("Отгружено", String(row.shipped)),
        labelledNumber("Сумма отгрузок", rubles(row.shippedAmount)),
      );
      return tr;
    }));
  }

  function renderHistory(order) {
    const created = { kind: "created", date: order.date, author: order.manager };
    const timeline = order.history[0]?.kind === "created" ? order.history : [created, ...order.history];
    byId("kabinet-history").replaceChildren(...[...timeline].reverse().map(event => {
      const row = element("li");
      let action = event.text;
      if (event.kind === "created") action = "Заявка создана";
      if (event.kind === "status") action = `${statusLabels[event.from]} → ${statusLabels[event.to]}`;
      const author = managers[event.author] ?? event.author;
      const meta = element("p", "small muted");
      const time = element("time", "", formatDate(event.date).short);
      time.dateTime = event.date;
      meta.append(time, ` · ${author}`);
      row.append(meta, element("p", "", action));
      return row;
    }));
  }

  function renderOrder(order) {
    byId("kabinet-order-missing").hidden = Boolean(order);
    byId("kabinet-order-content").hidden = !order;
    if (!order) return;
    byId("kabinet-order-title").textContent = `Заявка №\u00a0${order.number}`;
    byId("kabinet-order-buyer").textContent = buyers[order.buyer].name;
    byId("kabinet-order-date").textContent = formatDate(order.date).short;
    byId("kabinet-order-manager").textContent = managers[order.manager];
    statusField.value = currentStatus(order);
    byId("kabinet-items").replaceChildren(...order.items.map(item => {
      const row = element("tr");
      row.setAttribute("role", "row");
      const name = element("td", "", formatItemName(item.name));
      name.setAttribute("role", "cell");
      row.append(
        name,
        labelledNumber("Количество", `${item.quantity}\u00a0${item.unit}`),
        labelledNumber("Цена", rubles(item.priceKopecks)),
        labelledNumber("Сумма", rubles(item.quantity * item.priceKopecks)),
      );
      return row;
    }));
    byId("kabinet-order-total").textContent = rubles(orderAmount(order));
    docsLink.href = `/demo/dokumenty/?zayavka=${order.number}`;
    renderHistory(order);
  }

  function saveOrder(updated) {
    orders = orders.map(order => order.number === updated.number ? updated : order);
    saveOrders(tabStorage, orders);
  }

  function updateEstimate() {
    const total = catalog[Number(newItem.value)].priceKopecks * quantity.valueAsNumber;
    const error = byId("kabinet-new-error");
    const permissible = quantity.validity.valid && Number.isSafeInteger(total);
    byId("kabinet-estimate").textContent = permissible ? rubles(total) : "—";
    if (permissible) {
      quantity.removeAttribute("aria-invalid");
      error.hidden = true;
    }
    return permissible;
  }

  function showRoute(focus = false) {
    cancelDrag();
    const hash = location.hash;
    const route = hash.slice(1);
    const match = /^zayavka-(\d+)$/.exec(route);
    const screen = match ? "kabinet-order" : ["doska", "otchet", "novaya"].includes(route) ? route : "zayavki";
    for (const section of screens) section.hidden = section.id !== screen;
    for (const link of app.querySelectorAll(".kabinet-nav a")) {
      if (link.hash === `#${screen}` || (match && link.hash === "#zayavki")) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }

    switch (screen) {
      case "kabinet-order":
        openedOrder = orders.find(order => order.number === Number(match[1]));
        commentForm.reset();
        renderOrder(openedOrder);
        break;
      case "doska":
        renderBoard();
        break;
      case "otchet":
        renderReport();
        break;
      case "novaya":
        if (previousHash !== undefined && previousHash !== hash && !history.state?.kabinetFormFrom) {
          history.replaceState({ kabinetFormFrom: previousHash || "#zayavki" }, "");
        }
        newForm.reset();
        updateEstimate();
        break;
      default:
        renderList();
    }
    previousHash = hash;
    if (focus) {
      app.scrollIntoView({ block: "start" });
      const target = byId(screen).querySelector("h2[tabindex]:not([hidden])");
      if (openedOrder || screen !== "kabinet-order") target?.focus({ preventScroll: true });
      else byId("kabinet-order-missing").focus({ preventScroll: true });
    }
  }

  const cancelDrag = bindBoardDrag(board, (number, status) => {
    const order = orders.find(order => order.number === number);
    saveOrder(changeStatus(order, status, new Date()));
    renderBoard();
    byId("kabinet-board-update").textContent = `Заявка №\u00a0${number}. ${statusLabels[status]}.`;
  });

  byId("kabinet-filters").addEventListener("input", renderList);
  ordersBody.addEventListener("click", event => {
    const row = event.target.closest("[data-order-number]");
    if (row && !event.target.closest("a")) location.hash = orderHash(row.dataset.orderNumber);
  });

  statusField.addEventListener("change", () => {
    openedOrder = changeStatus(openedOrder, statusField.value, new Date());
    saveOrder(openedOrder);
    renderHistory(openedOrder);
  });
  commentForm.addEventListener("submit", event => {
    event.preventDefault();
    const updated = addComment(openedOrder, byId("kabinet-comment").value, new Date());
    if (updated === openedOrder) return;
    openedOrder = updated;
    saveOrder(updated);
    renderHistory(updated);
    commentForm.reset();
  });
  docsLink.addEventListener("click", () => saveCabinetDeal(tabStorage, orderDeal(openedOrder)));

  newForm.addEventListener("input", updateEstimate);
  newForm.addEventListener("submit", event => {
    event.preventDefault();
    if (!updateEstimate()) {
      const error = byId("kabinet-new-error");
      error.textContent = quantity.validity.valid
        ? "Уменьшите количество. Сумма слишком большая."
        : "Введите целое количество не меньше одного.";
      error.hidden = false;
      quantity.setAttribute("aria-invalid", "true");
      quantity.focus();
      return;
    }
    const order = createOrder(orders, {
      buyer: newBuyer.value, manager: newManager.value, item: catalog[Number(newItem.value)],
      quantity: quantity.valueAsNumber, comment: byId("kabinet-new-comment").value,
    }, new Date());
    orders = [...orders, order];
    saveOrders(tabStorage, orders);
    for (const field of Object.values(filters)) field.value = "";
    location.hash = orderHash(order.number);
  });
  cancel.addEventListener("click", event => {
    if (!history.state?.kabinetFormFrom) return;
    event.preventDefault();
    history.back();
  });

  byId("kabinet-reset").addEventListener("click", () => {
    resetStorage(tabStorage);
    orders = initialOrders(seed, new Date());
    for (const field of Object.values(filters)) field.value = "";
    board.scrollLeft = 0;
    if (location.hash !== "#zayavki") location.hash = "#zayavki";
    else showRoute();
  });
  window.addEventListener("hashchange", () => showRoute(true));
  app.hidden = false;
  showRoute();
}

async function load(name) {
  const response = await fetch(`/assets/demo/${name}.json`);
  if (!response.ok) throw new Error(`Не удалось загрузить ${name}: HTTP ${response.status}`);
  return response.json();
}

goal("demo_open");
Promise.all([load("zayavki"), load("sdelki")])
  .then(([seed, { buyers }]) => mount(seed, buyers))
  .catch(error => {
    console.error(error);
    byId("kabinet-load-error").hidden = false;
  });
