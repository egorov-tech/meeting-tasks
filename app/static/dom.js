export const $ = (id) => document.getElementById(id);

export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((child) => child != null));
  return node;
}

const rules = new Intl.PluralRules("ru");
export const count = (n, one, few, many) => n + " " + ({ one, few }[rules.select(n)] ?? many);

let timer;

/** Короткое сообщение внизу экрана. undo добавляет кнопку «Вернуть». */
export function notify(message, undo) {
  const box = $("notice");
  clearTimeout(timer);
  box.querySelector("button")?.remove();
  box.firstElementChild.textContent = message;
  if (undo) {
    const back = el("button", { className: "link", type: "button" }, "Вернуть");
    back.onclick = () => {
      hideNotice();
      undo();
    };
    box.append(back);
  }
  box.classList.add("on");
  const wait = () => {
    timer = setTimeout(() => (box.matches(":hover, :focus-within") ? wait() : hideNotice()), undo ? 7000 : 2600);
  };
  wait();
}

export function hideNotice() {
  clearTimeout(timer);
  $("notice").classList.remove("on");
}
