const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");

function notifications({items = [], unread = 0} = {}) {
  const states = [false, items, unread, false]; let cursor = 0;
  const unit = {exports: {}};
  const source = ts.transpileModule(fs.readFileSync(path.join(root, "src/components/auth/auth-navigation.tsx"), "utf8"), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX},
  }).outputText + "\nexports.NotificationPanel = RoomNotifications;";
  vm.runInNewContext(source, {module: unit, exports: unit.exports, Date, require: name => {
    if (name === "react") return {
      useState() { const slot = cursor++; return [states[slot], next => {states[slot] = next;}]; }, useEffect() {},
    };
    if (name === "react/jsx-runtime") return require(name);
    if ((name === "next/link" || name === "@/components/navigation/navigation-link")) return {__esModule: true, default: "a"};
    if (name === "@/components/ui/button") return {LinkButton: "a"};
    if (name === "@/lib/supabase/client") return {createClient() {throw Error("No network permitted");}};
    throw Error("Unmocked dependency " + name);
  }});
  return {render() {cursor = 0; return unit.exports.NotificationPanel();}};
}

function nodes(node, result = []) {
  if (Array.isArray(node)) node.forEach(child => nodes(child, result));
  else if (node && typeof node === "object" && node.props) {
    result.push(node); nodes(node.props.children, result);
  }
  return result;
}
function openPanel(harness) {
  nodes(harness.render()).find(node => node.type === "button").props.onClick();
  return nodes(harness.render()).find(node => node.type === "section");
}

test("Bell toggles a single notification panel and keeps its accessibility state", () => {
  const harness = notifications();
  assert.equal(nodes(harness.render()).filter(node => node.type === "section").length, 0);
  const panel = openPanel(harness);
  assert.equal(panel.props["aria-label"], "Room notifications");
  assert.equal(nodes(harness.render()).find(node => node.type === "button").props["aria-expanded"], true);
  nodes(harness.render()).find(node => node.type === "button").props.onClick();
  assert.equal(nodes(harness.render()).filter(node => node.type === "section").length, 0);
});

test("Mobile panel uses viewport edges, responsive width and bounded scrolling", () => {
  const classes = new Set(openPanel(notifications()).props.className.split(/\s+/));
  for (const value of ["fixed", "left-4", "right-4", "top-20", "w-auto", "overflow-auto", "max-h-[min(20rem,calc(100dvh-6rem))]"])
    assert.ok(classes.has(value), value);
});

test("Desktop panel retains its existing anchored 16rem width and 20rem maximum height", () => {
  const classes = new Set(openPanel(notifications()).props.className.split(/\s+/));
  for (const value of ["sm:absolute", "sm:left-auto", "sm:right-0", "sm:top-auto", "sm:w-64", "sm:max-h-80", "mt-2", "shadow-lg"])
    assert.ok(classes.has(value), value);
});

test("Unread count, read controls and relevant room link remain in the opened panel", () => {
  const item = {id: "notification", room_id: "room", event: "accepted", created_at: "2026-12-12T00:00:00Z", read_at: null};
  const harness = notifications({items: [item], unread: 10});
  const panel = openPanel(harness);
  const all = nodes(harness.render());
  assert.ok(all.some(node => node.type === "span" && node.props.children === "9+"));
  assert.ok(nodes(panel).some(node => node.type === "button" && node.props.children === "Mark all as read"));
  assert.ok(nodes(panel).some(node => node.type === "button" && node.props.children === "Mark as read"));
  const link = nodes(panel).find(node => node.props.href === "/partners/room");
  assert.equal(link.props.children, "Application accepted");
  link.props.onClick();
  assert.equal(nodes(harness.render()).filter(node => node.type === "section").length, 0);
});

test("Revoked acceptance notification explains removal and links to its existing room", () => {
  const harness = notifications({ items: [{ id: "removal", room_id: "room", event: "removed", created_at: "2026-12-13T12:00:00Z", read_at: null }], unread: 1 });
  const panel = openPanel(harness); const all = nodes(panel);
  assert.ok(all.some(node => node.props.children === "Removed from room" && node.props.href === "/partners/room"));
  assert.ok(all.some(node => typeof node.props.children === "string" && node.props.children.includes("previous acceptance has been revoked")));
  assert.ok(all.some(node => node.props.children === "Mark as read"));
});
