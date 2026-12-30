// Runs in every page, together with the scripts of the page: sees its errors, as the red
// lines in Chrome's Console. It changes nothing, and errors-relay.js takes them from here.
// The last line is a source map with "ignoreList". Without it, the links in the Console
// would point to this file, and not to the file of the page that made the error.
// The name in "sourceURL" is for Chrome's page of extensions. Without it, Chrome lists the
// errors of all pages there as errors of this extension.
(() => {
  const EVENT = "enhanced-browser-error";
  const MOST_LETTERS = 600;
  const send = (kind, text, where) =>
    dispatchEvent(new CustomEvent(EVENT, { detail: JSON.stringify({ kind, text: text.slice(0, MOST_LETTERS), where }) }));

  // The first place in a stack, such as "https://a.com/app.js:10:5".
  const placeOf = (stack) => /((?:https?|file):\/\/[^\s)]+:\d+:\d+)/.exec(stack ?? "")?.[1] ?? null;

  function describe(value) {
    if (typeof value === "string") return value;
    if (value instanceof Error) return `${value.name}: ${value.message}`;
    if (value instanceof Element) return `<${value.localName}>`;
    try {
      return JSON.stringify(value) ?? String(value);
    } catch {
      return Object.prototype.toString.call(value);
    }
  }

  // The console puts the other values into the first text, in place of "%s" and similar.
  function format([first, ...rest]) {
    let text = describe(first);
    if (typeof first === "string") {
      text = first.replace(/%([sdifoOc%])/g, (all, type) => {
        if (type === "%") return "%";
        if (rest.length === 0) return all;
        const value = describe(rest.shift());
        return type === "c" ? "" : value; // A style.
      });
    }
    return [text, ...rest.map(describe)].join(" ");
  }

  addEventListener("error", ({ message, filename, lineno, colno }) => {
    if (message) send("Error", message, filename ? `${filename}:${lineno}:${colno}` : null);
  });
  addEventListener("unhandledrejection", ({ reason }) => {
    send("Promise", `Uncaught (in promise) ${describe(reason)}`, placeOf(reason?.stack));
  });
  console.error = new Proxy(console.error, {
    apply(target, self, values) {
      try {
        const error = values.find((value) => value instanceof Error);
        send("Console", format(values), placeOf((error ?? new Error()).stack));
      } catch {
        // The page must not notice a fault here.
      }
      return Reflect.apply(target, self, values);
    },
  });
})();
//# sourceURL=enhanced-browser-errors.js
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJzb3VyY2VzIjpbImVycm9ycy1ob29rLmpzIl0sInNvdXJjZXNDb250ZW50IjpbIi8vIFNlZSBlcnJvcnMtaG9vay5qcyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiQUFBQSIsImlnbm9yZUxpc3QiOlswXX0=
