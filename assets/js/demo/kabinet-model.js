export const STATUSES = ["new", "work", "payment", "shipped", "closed"];
export const STATE_KEY = "demo-kabinet-v1";
const DEAL_KEY = "demo-kabinet-deal-v1";
const FIRST_NUMBER = 25;
const VISITOR = "Вы";

function dayBefore(today, days = 0) {
  const date = new Date(today);
  date.setDate(date.getDate() - days);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function initialOrders(seed, today) {
  return seed.orders.map(({ daysAgo, history, ...order }) => ({
    ...order,
    date: dayBefore(today, daysAgo),
    history: history.map(({ daysAgo, ...event }) => ({ ...event, date: dayBefore(today, daysAgo) })),
  }));
}

export function currentStatus(order) {
  return order.history.findLast(event => event.kind === "status")?.to ?? "new";
}

export function orderAmount({ items }) {
  return items.reduce((total, item) => total + item.quantity * item.priceKopecks, 0);
}

function newestFirst(a, b) {
  return b.date.localeCompare(a.date) || b.number - a.number;
}

export function filterOrders(orders, buyers, { status, buyer, manager, search = "" } = {}) {
  const query = search.trim().toLocaleLowerCase("ru");
  return orders.filter(order =>
    (!status || currentStatus(order) === status) &&
    (!buyer || order.buyer === buyer) &&
    (!manager || order.manager === manager) &&
    (!query || String(order.number).includes(query) || buyers[order.buyer].name.toLocaleLowerCase("ru").includes(query))
  ).sort(newestFirst);
}

function appendEvent(order, event, today) {
  return { ...order, history: [...order.history, { ...event, date: dayBefore(today), author: VISITOR }] };
}

export function changeStatus(order, to, today) {
  const from = currentStatus(order);
  if (from === to || !STATUSES.includes(to)) return order;
  return appendEvent(order, { kind: "status", from, to }, today);
}

export function addComment(order, text, today) {
  text = text.trim();
  return text ? appendEvent(order, { kind: "comment", text }, today) : order;
}

export function createOrder(orders, { buyer, manager, item, quantity, comment }, today) {
  const number = orders.reduce((last, order) => Math.max(last, order.number), FIRST_NUMBER - 1) + 1;
  const order = { number, buyer, manager, date: dayBefore(today), items: [{ ...item, quantity }], history: [] };
  return addComment(appendEvent(order, { kind: "created" }, today), comment, today);
}

export function weekReport(orders, managers, today) {
  const start = dayBefore(today, 6);
  const end = dayBefore(today);
  const staleSince = dayBefore(today, 3);
  const report = {
    start, end,
    created: { count: 0, amount: 0n },
    shipped: { count: 0, amount: 0n },
    closed: { count: 0, amount: 0n },
    payment: { count: 0, amount: 0n },
    inactive: [],
    managers: Object.keys(managers).map(key => ({ key, created: 0, shipped: 0, shippedAmount: 0n })),
  };
  const byManager = new Map(report.managers.map(row => [row.key, row]));
  const inPeriod = date => date >= start && date <= end;

  function record(bucket, amount) {
    bucket.count += 1;
    bucket.amount += amount;
  }

  for (const order of [...orders].sort(newestFirst)) {
    const amount = BigInt(orderAmount(order));
    const manager = byManager.get(order.manager);
    if (inPeriod(order.date)) {
      record(report.created, amount);
      manager.created += 1;
    }
    // Заявку, которую за неделю отгрузили или закрыли дважды (статус двигали назад), считаем один раз.
    const reached = new Set(order.history
      .filter(event => event.kind === "status" && inPeriod(event.date))
      .map(event => event.to));
    if (reached.has("closed")) record(report.closed, amount);
    if (reached.has("shipped")) {
      record(report.shipped, amount);
      manager.shipped += 1;
      manager.shippedAmount += amount;
    }
    const status = currentStatus(order);
    if (status === "payment") record(report.payment, amount);
    if (status !== "closed" && (order.history.at(-1)?.date ?? order.date) <= staleSince) {
      report.inactive.push({ number: order.number, buyer: order.buyer });
    }
  }
  return report;
}

export function orderDeal({ number, buyer, date, items }) {
  return { number, buyer, date, items };
}

function validDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    new Date(`${value}T00:00:00Z`).toJSON()?.slice(0, 10) === value;
}

function validDeal(deal, buyers) {
  return deal && Number.isSafeInteger(deal.number) && deal.number >= FIRST_NUMBER &&
    typeof deal.buyer === "string" && Object.hasOwn(buyers, deal.buyer) &&
    validDate(deal.date) && Array.isArray(deal.items) && deal.items.length > 0 &&
    deal.items.every(item =>
      item && typeof item.name === "string" && item.name.trim() &&
      typeof item.unit === "string" && item.unit.trim() &&
      Number.isSafeInteger(item.quantity) && item.quantity >= 1 &&
      Number.isSafeInteger(item.priceKopecks) && item.priceKopecks >= 0
    ) && Number.isSafeInteger(orderAmount(deal));
}

function validOrder(order, buyers, { managers, catalog }) {
  if (!validDeal(order, buyers) || !Object.hasOwn(managers, order.manager) || !Array.isArray(order.history)) {
    return false;
  }
  if (!order.items.every(item => catalog.some(product =>
    product.name === item.name && product.unit === item.unit && product.priceKopecks === item.priceKopecks
  ))) return false;

  let date = order.date;
  let status = "new";
  return order.history.every((event, index) => {
    if (!event || !validDate(event.date) || event.date < date ||
        (event.author !== VISITOR && !Object.hasOwn(managers, event.author))) return false;
    date = event.date;
    switch (event.kind) {
      case "created": return index === 0 && date === order.date;
      case "comment": return typeof event.text === "string" && event.text.trim().length > 0;
      case "status":
        if (event.from !== status || event.to === status || !STATUSES.includes(event.to)) return false;
        status = event.to;
        return true;
      default: return false;
    }
  });
}

function read(storage, key) {
  try {
    return JSON.parse(storage?.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function save(storage, key, value) {
  try {
    storage?.setItem(key, JSON.stringify(value));
  } catch {
    // При ограничении хранилища текущий экран остаётся доступным.
  }
}

export function readOrders(storage, initial, buyers, seed) {
  const orders = read(storage, STATE_KEY);
  if (!Array.isArray(orders) || !orders.every(order => validOrder(order, buyers, seed))) return initial;
  const numbers = new Set(orders.map(order => order.number));
  if (numbers.size !== orders.length || !initial.every(order => numbers.has(order.number))) return initial;
  return orders;
}

export function saveOrders(storage, orders) {
  save(storage, STATE_KEY, orders);
}

export function readCabinetDeal(storage, number, buyers) {
  const deal = read(storage, DEAL_KEY);
  return validDeal(deal, buyers) && String(deal.number) === number ? deal : null;
}

export function saveCabinetDeal(storage, deal) {
  save(storage, DEAL_KEY, deal);
}

export function resetStorage(storage) {
  try {
    storage?.removeItem(STATE_KEY);
    storage?.removeItem(DEAL_KEY);
  } catch {
    // Исходные данные всё равно можно показать на текущем экране.
  }
}
