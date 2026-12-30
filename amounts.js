// Los puntos son de presentación. Durante la edición se conservan la coma y
// los ceros finales. Sólo se pasa al formato numérico al leer el importe.
const grouped = /^\d{1,3}(?:\.\d{3})+(?:,\d*)?$/;
const tokens = /\d[\d.,]*|[.,]\d+/g;

function localToken(raw) {
  if (grouped.test(raw)) return raw.replaceAll(".", "");
  if (/^\d{1,3}(?:,\d{3})+\.\d{1,2}$/.test(raw)) return raw.replaceAll(",", "").replace(".", ",");
  if (/^\d*\.\d{0,2}$/.test(raw)) return raw.replace(".", ",");
  return raw;
}

function display(raw, finish=false) {
  const text = localToken(raw);
  if (!/^\d*(?:,\d*)?$/.test(text) || !text) return raw;
  let [whole, fraction] = text.split(",");
  whole = (whole || "0").replace(/^0+(?=\d)/, "");
  const integer = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  if (fraction === undefined) return integer;
  return integer + "," + (finish ? fraction.padEnd(2, "0") : fraction);
}

export function amountValue(input) {
  const text = localToken(input.value.trim());
  if (!text) return "";
  return /^\d+(?:,\d{0,2})?$/.test(text) ? text.replace(",", ".") : "NaN";
}

function validate(input) {
  const value = amountValue(input), n = Number(value);
  const invalid = value === "" ? !!input.value : !Number.isSafeInteger(Math.round(n*100)) ||
    (input.min !== "" && n < Number(input.min)) || (input.max !== "" && n > Number(input.max));
  input.setCustomValidity(invalid ? "Revisá el importe y los decimales." : "");
}

export function setAmount(input, value) {
  input.value = display(String(value), true);
  validate(input);
}

// En la carga rápida se respetan las fechas. En Calc se formatea cada operando.
function rewrite(value, kind, change) {
  if (kind === "money") return change(value);
  if (kind === "quick") {
    return value.replace(/\d{1,2}\/\d{1,2}(?:\/\d{0,4})?|\d[\d.,]*/g,
      token => token.includes("/") || /^\d{1,3}$/.test(token) ? token : change(token));
  }
  return value.replace(tokens, change);
}

function bind(input, kind) {
  const monetary = kind === "money";
  if (monetary) {
    const value = input.value;
    input.type = "text";
    input.inputMode = "decimal";
    input.dataset.money = "1";
    input.step = "0.01";
    setAmount(input, value);
  }
  let deletingPoint, paste;
  let dotAsComma = false;
  input.addEventListener("beforeinput", event => {
    deletingPoint = null;
    const i = input.selectionStart;
    paste = null;
    if (monetary && event.inputType === "insertFromPaste") {
      paste = { left: input.value.slice(0, i), right: input.value.slice(input.selectionEnd) };
    }
    if (i !== input.selectionEnd || event.isComposing) return;
    const backwards = event.inputType === "deleteContentBackward";
    const index = backwards ? i-1 : i;
    if ((backwards || event.inputType === "deleteContentForward") && input.value[index] === ".")
      deletingPoint = { index, backwards };
  });

  function edit(event) {
    if (event.isComposing) return;
    let raw = input.value;
    let caret = input.selectionStart ?? raw.length;
    // WebKit y Chromium no siempre aplican una selección cambiada en beforeinput.
    // Si el navegador quitó sólo el punto, avanzar sobre el dígito vecino.
    if (deletingPoint && caret === deletingPoint.index && event.inputType?.startsWith("delete")) {
      const pos = deletingPoint.backwards ? caret-1 : caret;
      if (/\d/.test(raw[pos] || "")) {
        raw = raw.slice(0,pos) + raw.slice(pos+1);
        caret = pos;
      }
    }
    deletingPoint = null;
    const inserted = event.data;
    const typed = event.inputType === "insertText" && inserted?.length === 1;
    const deleting = event.inputType?.startsWith("delete");
    let text = raw;
    if (paste && event.inputType === "insertFromPaste" && raw.startsWith(paste.left) && raw.endsWith(paste.right)) {
      const chunk = raw.slice(paste.left.length, raw.length - paste.right.length).trim().replace(/^(?:ARS\s*)?\$\s*/i, "");
      text = localToken(paste.left.replaceAll(".", "") + localToken(chunk) + paste.right.replaceAll(".", ""));
      dotAsComma = false;
    } else if (typed || deleting) {
      // Los puntos que ya estaban antes de editar no son decimales, aun si
      // insertar o quitar un dígito dejó los grupos desalineados.
      if (typed && inserted === "." && (kind !== "quick" || /\d/.test(raw[caret-2] || ""))) {
        text = raw.slice(0, caret-1) + "," + raw.slice(caret);
        dotAsComma = true;
      } else if (typed && !/\d/.test(inserted)) dotAsComma = false;
      text = rewrite(text, kind, part => part.replaceAll(".", ""));
      // Admite escribir también los puntos a mano en un teclado decimal.
      if (dotAsComma && /(?:^|[^\d,])\d+,\d{3}$/.test(text)) {
        text = text.replace(/,(\d{3})$/, "$1");
        dotAsComma = false;
      }
    } else {
      dotAsComma = false;
      if (monetary) text = text.trim().replace(/^(?:ARS\s*)?\$\s*/i,"");
    }
    paste = null;
    const formatted = rewrite(text, kind, part => display(part));
    if (formatted !== input.value) {
      // Conservar la cantidad de caracteres significativos a la derecha.
      let tail = raw.slice(caret).replaceAll(".", "").length, pos = formatted.length;
      while (pos && tail) if (formatted[--pos] !== ".") tail--;
      input.value = formatted;
      input.setSelectionRange(pos, pos);
    }
    if (monetary) validate(input);
  }
  input.addEventListener("input", edit);
  input.addEventListener("compositionend", edit);
  if (monetary) input.addEventListener("blur", () => {
    dotAsComma = false;
    if (input.validity.valid) setAmount(input, input.value);
  });
}

export function setupAmounts(root) {
  for (const el of root.querySelectorAll('input[type=number]')) {
    if (!/^(amount|income|sum\d+|fixed|total|cash|financed|free|saving|monthlyBudget|sessionValue|fixedExpenses|variableExpenses|minimumGoal|idealGoal)$/.test(el.name)
      && el.form?.dataset.form !== "category-budgets" && !["week-amount","radar-amount"].includes(el.id)) continue;
    bind(el, "money");
  }
  for (const el of root.querySelectorAll('input[name=quick],input[data-calc][name=expression]')) {
    if (!el.dataset.money) bind(el, el.name);
  }
  for (const form of root.querySelectorAll("form")) {
    form.addEventListener("formdata", e => {
      for (const el of form.querySelectorAll("[data-money][name]:enabled"))
        if (e.formData.has(el.name)) e.formData.set(el.name, amountValue(el));
    });
  }
  const expense = root.querySelector('[data-form=expense]');
  if (expense) expense.addEventListener("invalid", () => { expense.querySelector("[data-fields]").open = true; }, true);
}
