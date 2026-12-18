import { amountInWords, formatDate, formatMoney, includedVat, formatItemName, VAT_RATE } from "./money.js";

function taxDetails({ inn, kpp }) {
  return kpp ? `ИНН ${inn}, КПП ${kpp}` : `ИНН ${inn}`;
}

export function createDocuments(seller, buyer, deal, { quantities, withVat = false } = {}) {
  const date = formatDate(deal.date);
  const number = deal.number;
  const items = deal.items.map((item, index) => {
    const quantity = quantities?.[index] ?? item.quantity;
    return { ...item, quantity, amount: quantity * item.priceKopecks };
  });
  const total = items.reduce((sum, item) => sum + item.amount, 0);
  const totalText = formatMoney(total);
  const words = amountInWords(total);
  const vatText = withVat ? `В том числе НДС (${VAT_RATE}\u00a0%): ${formatMoney(includedVat(total))}` : "Без НДС";
  const totals = [`Итого: ${totalText}`, vatText];
  const table = {
    headers: ["№", "Товар", "Кол.", "Ед.", "Цена", "Сумма"],
    rows: items.map((item, index) => [
      index + 1, formatItemName(item.name), item.quantity, item.unit, formatMoney(item.priceKopecks), formatMoney(item.amount),
    ].map(String)),
    numeric: [0, 2, 4, 5],
  };
  const common = { table, words, watermark: "ДЕМО" };
  const contract = {
    ...common,
    title: `ДОГОВОР ПОСТАВКИ №\u00a0${number}`,
    placeDate: ["г.\u00a0Москва", date.short],
    introduction: `${seller.name} (Поставщик) и ${buyer.name} (Покупатель) заключили настоящий договор.`,
    totals,
    payment: "Оплата в течение пяти банковских дней.",
    signaturesTitle: "Реквизиты и подписи сторон",
    signatures: [
      {
        label: "Поставщик",
        details: [
          seller.name, taxDetails(seller), seller.address,
          `${seller.bank}, БИК ${seller.bik}`,
          `К/с ${seller.correspondentAccount}`, `Р/с ${seller.account}`,
        ],
        line: `__________ / ${seller.director}`,
      },
      {
        label: "Покупатель",
        details: [buyer.name, taxDetails(buyer), buyer.address],
        line: "__________",
      },
    ],
  };
  const invoice = {
    ...common,
    title: `СЧЁТ НА ОПЛАТУ №\u00a0${number} от ${date.long}`,
    bankOwner: `${seller.name}, ${taxDetails(seller)}`,
    bankRows: [
      [`Банк получателя: ${seller.bank}`, "БИК", seller.bik],
      ["", "К/с", seller.correspondentAccount],
      [`Получатель: ${seller.name}`, "Сч. №", seller.account],
    ],
    parties: [
      `Поставщик: ${seller.name}, ${taxDetails(seller)}, ${seller.address}`,
      `Покупатель: ${buyer.name}, ${taxDetails(buyer)}`,
    ],
    basis: `Основание: договор поставки №\u00a0${number} от ${date.short}`,
    totals: [...totals, `Всего к оплате: ${totalText}`],
    summary: `Всего наименований ${items.length}, на сумму ${totalText}\u00a0руб.`,
    signatures: [
      { label: "Руководитель", line: `__________ / ${seller.director}` },
      { label: "Бухгалтер", line: `__________ / ${seller.accountant}` },
    ],
  };
  return { date, items, totalText, contract, invoice };
}
