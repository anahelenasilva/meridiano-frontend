import "@testing-library/jest-dom/vitest";

// jsdom has no ResizeObserver. Radix needs it for the hidden input it renders
// behind a Checkbox or Switch that sits inside a form.
if (!("ResizeObserver" in globalThis)) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// jsdom has no pointer capture or scrollIntoView. Radix Select calls them
// when it opens.
if (typeof Element !== "undefined") {
  Element.prototype.scrollIntoView ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
}
