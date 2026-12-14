const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const root = path.resolve(__dirname, "..");
function compile(file, imports = {}, globals = {}) {
  const unit = { exports: {} };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root, file), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { module: unit, exports: unit.exports, URL, Error,
    require: name => imports[name] || (name === "react/jsx-runtime" ? require(name) : (() => { throw Error(name); })()), ...globals });
  return unit.exports;
}
function fixture() {
  let now = 0, sequence = 0; const timers = new Map();
  const api = compile("src/lib/navigation-loading.ts", {}, {
    setTimeout(fn, delay) { const id = ++sequence; timers.set(id, { fn, at: now + delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
  });
  return { api, store: api.navigationLoading, advance(ms) { now += ms; for (const [id, timer] of [...timers]) if (timer.at <= now && timers.delete(id)) timer.fn(); }, get timers() { return timers.size; } };
}
test("Navigation starts synchronously but fast completion never shows a modal", () => {
  const f = fixture(); assert.equal(f.store.begin("/faculty", "/"), true);
  assert.equal(f.store.getSnapshot().visible, false); f.advance(149);
  assert.equal(f.store.getSnapshot().visible, false); f.store.finish(); f.advance(1000);
  assert.equal(f.store.getSnapshot(), null); assert.equal(f.timers, 0);
});
test("Slow navigation displays contextual feedback without delaying navigation", () => {
  const f = fixture(); f.store.begin("/partners", "/"); f.advance(150);
  assert.equal(f.store.getSnapshot().visible, true);
  assert.equal(f.api.navigationMessage("/partners"), "Finding available rooms...");
  assert.equal(f.api.navigationMessage("/faculty/example"), "Loading Supervisor Reviews...");
});
test("Duplicate starts are rejected immediately, before the visual delay", () => {
  const f = fixture(); f.store.begin("/faculty", "/"); assert.equal(f.store.begin("/partners", "/"), false);
  assert.equal(f.store.getSnapshot().destination, "/faculty");
});
test("Back/forward interruption replaces the generation and stale completion cannot dismiss it", () => {
  const f = fixture(); f.store.begin("/faculty", "/"); const old = f.store.getSnapshot().id;
  assert.equal(f.store.begin("/partners", "/faculty", true), true); f.store.finish(old);
  assert.equal(f.store.getSnapshot().destination, "/partners"); f.advance(150); assert.ok(f.store.getSnapshot().visible);
});
test("Failed/no-op navigation is bounded and dismissal releases timers and subscriptions", () => {
  const f = fixture(); let updates = 0; const unsubscribe = f.store.subscribe(() => updates++);
  f.store.begin("/faculty", "/"); f.advance(30000); assert.equal(f.store.getSnapshot(), null);
  assert.equal(f.timers, 0); unsubscribe(); const previous = updates; f.store.begin("/partners", "/");
  assert.equal(updates, previous); f.store.finish();
});
for (const href of ["/#about", "/?filter=x", "https://outside.test/faculty", "mailto:test@example.test"]) test("Not a page navigation: " + href, () => {
  assert.equal(fixture().api.isPageNavigation(href, "https://example.test/"), false);
});
function linkFixture() {
  const f = fixture(); const Link = () => null;
  const Component = compile("src/components/navigation/navigation-link.tsx", {
    "next/link": { default: Link, __esModule: true }, "@/lib/navigation-loading": f.api,
  }, { window: { location: { href: "https://example.test/", pathname: "/" } } }).default;
  return { ...f, Component };
}
test("Next onNavigate starts internal links and prevents a duplicate navigation", () => {
  const f = linkFixture(); let prevented = 0;
  f.Component({ href: "/faculty" }).props.onNavigate({ preventDefault() { prevented++; } });
  f.Component({ href: "/partners" }).props.onNavigate({ preventDefault() { prevented++; } });
  assert.equal(prevented, 1); assert.equal(f.store.getSnapshot().destination, "/faculty");
});
test("Consumer-cancelled navigation never starts and modified clicks stay delegated to Next Link", () => {
  const f = linkFixture(); let prevented = false;
  const link = f.Component({ href: "/faculty", onNavigate(event) { event.preventDefault(); } });
  link.props.onNavigate({ preventDefault() { prevented = true; } });
  assert.ok(prevented); assert.equal(f.store.getSnapshot(), null);
  assert.equal(link.props.onClick, undefined); // Next owns modified/external/download click behavior.
});
test("Query-only links preserve their native behavior without starting loading", () => {
  const f = linkFixture(); f.Component({ href: "/?department=CSE" }).props.onNavigate({ preventDefault() { throw Error("Unexpected cancellation"); } });
  assert.equal(f.store.getSnapshot(), null);
});
function routerFixture(throwing = false) {
  const f = fixture(), calls = [];
  const router = { push(href) { calls.push(href); if (throwing) throw Error("Navigation failed"); }, replace(href) { calls.push(href); }, refresh() { calls.push("refresh"); }, back() { calls.push("back"); }, forward() { calls.push("forward"); } };
  const hook = compile("src/lib/use-navigation-router.ts", { react: { useMemo: fn => fn() }, "next/navigation": { useRouter: () => router }, "@/lib/navigation-loading": f.api }, { window: { location: { href: "https://example.test/", pathname: "/" } } }).useRouter;
  return { ...f, router: hook(), calls };
}
test("Programmatic push/replace start loading and duplicate requests never reach the router", () => {
  const f = routerFixture(); f.router.push("/faculty"); f.router.replace("/partners");
  assert.deepEqual(f.calls, ["/faculty"]); assert.equal(f.store.getSnapshot().destination, "/faculty");
});
test("Refresh does not show an unrelated navigation overlay", () => {
  const f = routerFixture(); f.router.refresh(); assert.deepEqual(f.calls, ["refresh"]); assert.equal(f.store.getSnapshot(), null);
});
test("Synchronous router failure clears the pending indicator", () => {
  const f = routerFixture(true); assert.throws(() => f.router.push("/faculty"), /Navigation failed/); assert.equal(f.store.getSnapshot(), null);
});
test("Programmatic back begins feedback while preserving the router operation", () => {
  const f = routerFixture(); f.router.back(); assert.deepEqual(f.calls, ["back"]); assert.equal(f.store.getSnapshot().destination, "");
});
test("Visible overlay renders accessible responsive dismissal and reduced-motion styling", () => {
  const f = fixture(); f.store.begin("/faculty", "/"); f.advance(150);
  const Component = compile("src/components/navigation/navigation-loading.tsx", {
    react: { useEffect() {}, useRef: () => ({ current: null }), useSyncExternalStore: (_subscribe, get) => get() },
    "next/navigation": { usePathname: () => "/" }, "@/lib/navigation-loading": f.api,
  }).NavigationLoading;
  const html = renderToStaticMarkup(React.createElement(Component, { children: React.createElement("main", null, "Original content") }));
  assert.ok(html.includes('role="dialog"')); assert.ok(html.includes('aria-modal="true"')); assert.ok(html.includes('inert=""'));
  assert.ok(html.includes("motion-reduce:animate-none")); assert.ok(html.includes("max-w-sm")); assert.ok(html.includes("px-4"));
  assert.ok(html.includes("Loading Supervisor Reviews...")); assert.ok(html.includes("Dismiss loading indicator"));
});


function providerFixture() {
  const f = fixture(); let pathname = "/", busy = false, cursor = 0;
  const slots = [], effects = [], events = new Map(), frames = new Map(); let frameId = 0, observer;
  const focus = { current: 0, previous: 0 };
  class Element { constructor() { this.isConnected = true; } focus() { focus.previous++; } }
  const document = { activeElement: new Element(), body: { style: { overflow: "auto" } } };
  const window = { location: { pathname }, addEventListener: (name, fn) => events.set(name, fn), removeEventListener: name => events.delete(name) };
  const hooks = {
    useRef(value) { const i = cursor++; if (!slots[i]) slots[i] = { current: value }; return slots[i]; },
    useSyncExternalStore: (_subscribe, get) => get(),
    useEffect(fn, deps) { const i = cursor++; const old = slots[i]; if (!old || deps.some((value, j) => value !== old.deps[j])) { effects.push(() => { old?.cleanup?.(); slots[i] = { deps, cleanup: fn() }; }); } },
  };
  const Component = compile("src/components/navigation/navigation-loading.tsx", {
    react: hooks, "next/navigation": { usePathname: () => pathname }, "@/lib/navigation-loading": f.api,
  }, { window, document, HTMLElement: Element,
    MutationObserver: class { constructor(fn) { this.fn = fn; observer = this; } observe() {} disconnect() {} },
    requestAnimationFrame(fn) { const id = ++frameId; frames.set(id, fn); return id; }, cancelAnimationFrame: id => frames.delete(id),
  }).NavigationLoading;
  function render() {
    cursor = 0; const tree = Component({ children: "Page content" });
    tree.props.children[0].props.ref.current = { querySelector: () => busy ? {} : null };
    if (tree.props.children[1]) tree.props.children[1].props.children.props.children[3].props.ref.current = { focus() { focus.current++; } };
    while (effects.length) effects.shift()(); return tree;
  }
  function flush() { for (const [id, fn] of [...frames]) if (frames.delete(id)) fn(); }
  render();
  return { ...f, render, flush, events, focus, document,
    navigate(path, loading) { pathname = path; window.location.pathname = path; busy = loading; render(); flush(); },
    ready() { busy = false; observer.fn(); flush(); },
    unmount() { slots.forEach(slot => slot?.cleanup?.()); },
  };
}
test("Overlay waits for destination readiness, not merely its pathname commit", () => {
  const h = providerFixture(); h.store.begin("/faculty", "/"); h.render(); h.flush();
  assert.ok(h.store.getSnapshot()); h.navigate("/faculty", true); assert.ok(h.store.getSnapshot());
  h.ready(); assert.equal(h.store.getSnapshot(), null); h.unmount();
});
test("Committed error/empty/static destination dismisses without a data marker", () => {
  const h = providerFixture(); h.store.begin("/faculty", "/"); h.navigate("/faculty", false);
  assert.equal(h.store.getSnapshot(), null); h.unmount();
});
test("Same-path filter/hash history clears the indicator instead of waiting for timeout", () => {
  const h = providerFixture(); h.store.begin("", "/"); h.events.get("popstate")();
  assert.equal(h.store.getSnapshot(), null); h.unmount();
});
test("Modal focus is contained, Escape restores page interaction, and unmount cleans listeners", () => {
  const h = providerFixture(); h.store.begin("/faculty", "/"); h.advance(150); h.render();
  assert.equal(h.document.body.style.overflow, "hidden"); let prevented = 0;
  h.events.get("keydown")({ key: "Tab", preventDefault() { prevented++; } });
  assert.equal(prevented, 1); assert.ok(h.focus.current >= 2);
  h.events.get("keydown")({ key: "Escape" }); h.render();
  assert.equal(h.document.body.style.overflow, "auto"); assert.equal(h.store.getSnapshot(), null);
  assert.ok(h.focus.previous > 0); h.unmount(); assert.equal(h.events.size, 0);
});
