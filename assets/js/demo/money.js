export const VAT_RATE = 22;

const units = ["", "один", "два", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять"];
const teens = [
  "десять", "одиннадцать", "двенадцать", "тринадцать", "четырнадцать",
  "пятнадцать", "шестнадцать", "семнадцать", "восемнадцать", "девятнадцать",
];
const tens = ["", "", "двадцать", "тридцать", "сорок", "пятьдесят", "шестьдесят", "семьдесят", "восемьдесят", "девяносто"];
const hundreds = ["", "сто", "двести", "триста", "четыреста", "пятьсот", "шестьсот", "семьсот", "восемьсот", "девятьсот"];
const ranks = [
  null,
  ["тысяча", "тысячи", "тысяч"],
  ["миллион", "миллиона", "миллионов"],
  ["миллиард", "миллиарда", "миллиардов"],
  ["триллион", "триллиона", "триллионов"],
];
const months = [
  "января", "февраля", "марта", "апреля", "мая", "июня",
  "июля", "августа", "сентября", "октября", "ноября", "декабря",
];

function declension(value, [one, few, many]) {
  if (value % 100 >= 11 && value % 100 <= 14) return many;
  const last = value % 10;
  if (last === 1) return one;
  return last >= 2 && last <= 4 ? few : many;
}

function tripletInWords(value, feminine) {
  const lastTwo = value % 100;
  const last = lastTwo % 10;
  const words = [hundreds[Math.floor(value / 100)]];
  if (lastTwo >= 10 && lastTwo < 20) {
    words.push(teens[last]);
  } else {
    const unit = feminine ? ({ 1: "одна", 2: "две" }[last] ?? units[last]) : units[last];
    words.push(tens[Math.floor(lastTwo / 10)], unit);
  }
  return words.filter(Boolean);
}

function splitAmount(kopecks) {
  const rest = kopecks % 100;
  return { rubles: (kopecks - rest) / 100, rest, cents: String(rest).padStart(2, "0") };
}

export function amountInWords(kopecks) {
  const { rubles, rest, cents } = splitAmount(kopecks);
  const groups = [];
  for (let rank = 0, remaining = rubles; remaining > 0; rank += 1) {
    const triplet = remaining % 1000;
    if (triplet) {
      const words = tripletInWords(triplet, rank === 1);
      if (rank) words.push(declension(triplet, ranks[rank]));
      groups.unshift(words.join(" "));
    }
    remaining = (remaining - triplet) / 1000;
  }
  const number = groups.join(" ") || "ноль";
  const rubleWord = declension(rubles, ["рубль", "рубля", "рублей"]);
  const kopeckWord = declension(rest, ["копейка", "копейки", "копеек"]);
  return `${number[0].toUpperCase()}${number.slice(1)} ${rubleWord} ${cents}\u00a0${kopeckWord}`;
}

export function includedVat(kopecks) {
  const rate = BigInt(VAT_RATE);
  const divisor = 100n + rate;
  // Добавляем половину делителя перед целочисленным делением.
  return Number((BigInt(kopecks) * rate + divisor / 2n) / divisor);
}

export function formatMoney(kopecks) {
  const { rubles, cents } = splitAmount(kopecks);
  return `${String(rubles).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0")},${cents}`;
}

export function formatRubles(kopecks) {
  const amount = BigInt(kopecks);
  const whole = String(amount / 100n).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
  const cents = amount % 100n;
  const fraction = cents ? `,${String(cents).padStart(2, "0")}` : "";
  return `${whole}${fraction}\u00a0₽`;
}

export function formatItemName(name) {
  return name.replace(/(\d) (шт\.|упаковок|листов|пар)(?=$|[ ,])/g, "$1\u00a0$2");
}

export function formatDate(isoDate) {
  const [year, month, day] = isoDate.split("-");
  return { short: `${day}.${month}.${year}`, long: `${Number(day)}\u00a0${months[Number(month) - 1]} ${year}\u00a0г.` };
}
