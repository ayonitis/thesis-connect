const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const root = path.resolve(__dirname, "..");
function compile(file, resolve, globals = {}) {
  const unit = { exports: {} };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root, file), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { module: unit, exports: unit.exports, URL, Error, require: resolve, ...globals });
  return unit.exports;
}
function load(file, cache = new Map()) {
  if (!cache.has(file)) cache.set(file, compile(file, name => {
    if (name.startsWith("@/")) return load("src/" + name.slice(2) + ".ts", cache);
    if (name.startsWith(".")) return load(path.posix.join(path.posix.dirname(file), name) + ".ts", cache);
    throw Error("Unexpected dependency " + name);
  }));
  return cache.get(file);
}
const data = load("src/lib/data/partner-rooms.ts");
function client({ id = "viewer", rows = [], queryError = null, rpcError = null } = {}) {
  const filters = [];
  return { filters, auth: { getUser: async () => ({ data: { user: { id, email: "student@g.bracu.ac.bd", is_anonymous: false, email_confirmed_at: "2026-11-01" } }, error: null }) },
    rpc: async name => name === "current_user_is_brac_eligible" ? { data: true, error: null } : { data: "created", error: rpcError },
    from: table => {
      assert.equal(table, "room_join_applications");
      const q = { select: () => q, eq: (key, value) => { filters.push([key, value]); return q; },
        maybeSingle: async () => ({ data: rows.find(row => filters.every(([key, value]) => row[key] === value)) ?? null, error: queryError }) };
      return q;
    },
  };
}
for (const status of ["pending", "accepted", "rejected", "withdrawn"]) test(status + " is retrieved without a status filter", async () => {
  const c = client({ rows: [{ id: "app", room_id: "room", applicant_user_id: "viewer", status }] });
  const result = await data.getOwnRoomApplication(c, "room");
  assert.equal(result.status, status); assert.equal(result.id, "app");
  assert.deepEqual(c.filters, [["room_id", "room"], ["applicant_user_id", "viewer"]]);
});
test("Another user's or another room's application does not block the viewer", async () => {
  const c = client({ rows: [{ room_id: "room", applicant_user_id: "other", status: "accepted" }, { room_id: "other-room", applicant_user_id: "viewer", status: "pending" }] });
  assert.equal(await data.getOwnRoomApplication(c, "room"), null);
  assert.equal(await data.submitRoomApplication(c, { roomId: "room" }), "created");
});
test("History errors are thrown, never returned as no application", async () => {
  await assert.rejects(data.getOwnRoomApplication(client({ queryError: { code: "42501" } }), "room"));
});
test("Only the known room/applicant unique violation receives the duplicate message", async () => {
  await assert.rejects(data.submitRoomApplication(client({ rpcError: { code: "23505", message: 'duplicate key value violates unique constraint "room_join_applications_room_id_applicant_user_id_key"' } }), { roomId: "room" }), /You have already applied to this room\. You cannot apply again\./);
  for (const error of [{ code: "23505", message: "another_unique_key" }, { code: "42501", message: "permission denied" }]) {
    await assert.rejects(data.submitRoomApplication(client({ rpcError: error }), { roomId: "room" }), e => !e.message.includes("already applied"));
  }
});
const room = { id: "room", title: "Test room", description: "Research", createdAt: "2026-11-01", memberCount: 1, additionalMembersNeeded: 2, expectedCgpaMin: 0, expectedCgpaMax: 4, hostCompletedCredits: 90 };
// Deterministic hook driver renders the real page JSX with mocked data, not live RPCs.
function pageHarness(file, options = {}) {
  const states = [], deps = [], effects = [], cleanups = new Map(), listeners = new Map();
  let cursor = 0, tree, roomId = "room", identity = "viewer", authListener, mounted = true, writesAfterUnmount = 0, reads = 0, submits = 0;
  const hooks = {
    useState(initial) { const i = cursor++; if (!(i in states)) states[i] = initial; return [states[i], value => {
      if (!mounted) writesAfterUnmount++;
      states[i] = typeof value === "function" ? value(states[i]) : value;
    }]; },
    useRef(initial) { const i = cursor++; if (!(i in states)) states[i] = { current: initial }; return states[i]; },
    useEffect(fn, next) { const i = cursor++; if (!deps[i] || next.some((v, j) => v !== deps[i][j])) {
      if (cleanups.has(i)) cleanups.get(i)();
      deps[i] = next; effects.push(() => { const cleanup = fn(); if (cleanup) cleanups.set(i, cleanup); });
    } },
    useMemo: fn => fn(),
  };
  const dummy = ({ children, href }) => React.createElement(href ? "a" : "div", { href }, children);
  const client = { auth: {
    getUser: async () => ({ data: { user: identity ? { id: identity } : null }, error: null }),
    onAuthStateChange: fn => { authListener = fn; return { data: { subscription: { unsubscribe() { authListener = null; } } } }; },
  } };
  const component = compile(file, name => {
    if (name === "react") return hooks;
    if (name === "react/jsx-runtime") return require(name);
    if ((name === "next/navigation" || name === "@/lib/use-navigation-router")) return { useParams: () => ({ roomId }) };
    if (name === "@/lib/data/partner-rooms") return {
      DUPLICATE_ROOM_APPLICATION_MESSAGE: data.DUPLICATE_ROOM_APPLICATION_MESSAGE,
      getPublicPartnerRoomById: async (_c, id) => ({ ...room, ...options.room, id }), isOwnPartnerRoom: async () => options.host ?? false,
      getOwnRoomApplication: async (_c, id) => {
        reads++;
        if (options.lookup) return options.lookup({ roomId: id, identity, reads });
        if (options.fail) throw Error("History unavailable");
        return options.status ? { id: "existing", status: options.status } : null;
      },
      submitRoomApplication: async () => { submits++; return options.submit ? options.submit() : "created"; },
    };
    if (name === "@/lib/supabase/client") return { createClient: () => client };
    if (name === "@/lib/departments") return { DEPARTMENTS: [] };
    if (name === "@/lib/auth/require-brac-user") return load("src/lib/auth/require-brac-user.ts");
    return { Footer: dummy, PageHeader: dummy, Button: dummy, LinkButton: dummy };
  }, { queueMicrotask, window: {
    addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener: (name, fn) => { if (listeners.get(name) === fn) listeners.delete(name); },
  } }).default;
  function nodes(node, result = []) {
    if (Array.isArray(node)) node.forEach(child => nodes(child, result));
    else if (React.isValidElement(node)) { result.push(node); nodes(node.props.children, result); }
    return result;
  }
  const api = {
    async html() {
      for (let i = 0; i < 4; i++) { cursor = 0; tree = component(); while (effects.length) effects.shift()(); await new Promise(resolve => setImmediate(resolve)); }
      return renderToStaticMarkup(tree);
    },
    focus() { listeners.get("focus")?.(); },
    switchUser(id) { identity = id; authListener?.("SIGNED_IN", id ? { user: { id } } : null); },
    navigate(id) { roomId = id; },
    async fill() {
      await api.html(); const all = nodes(tree);
      const inputs = all.filter(node => node.type === "input");
      ["3.5", "90", "https://example.test/contact"].forEach((value, i) => inputs[i].props.onChange({ target: { value } }));
      all.find(node => node.type === "select").props.onChange({ target: { value: "CSE" } });
      all.find(node => node.type === "textarea").props.onChange({ target: { value: "Research skills and interests" } });
      await api.html();
    },
    submit() { return nodes(tree).find(node => node.type === "form").props.onSubmit({ preventDefault() {} }); },
    retry() { nodes(tree).find(node => node.props.children === "Try again").props.onClick(); },
    unmount() { for (const cleanup of cleanups.values()) cleanup(); mounted = false; },
    get writesAfterUnmount() { return writesAfterUnmount; },
    get listeners() { return listeners.size + (authListener ? 1 : 0); },
    get submits() { return submits; },
  };
  return api;
}

for (const status of ["pending", "accepted", "rejected", "withdrawn"]) {
  test("Details shows " + status + " instead of another request", async () => {
    const html = await pageHarness("src/app/partners/[roomId]/page.tsx", { status }).html();
    assert.ok(html.includes(status[0].toUpperCase() + status.slice(1))); assert.ok(html.includes("cannot apply again")); assert.ok(!html.includes("Request to Join"));
  });
  test("Direct Join hides the form for " + status, async () => {
    const html = await pageHarness("src/app/partners/[roomId]/join/page.tsx", { status }).html();
    assert.ok(!html.includes("<form")); assert.ok(html.includes("cannot apply again"));
  });
}
for (const page of ["src/app/partners/[roomId]/page.tsx", "src/app/partners/[roomId]/join/page.tsx"]) test(page + " history failure denies requests", async () => {
  const html = await pageHarness(page, { fail: true }).html(); assert.ok(!html.includes("<form")); assert.ok(!html.includes(">Request to Join</a>")); assert.ok(html.includes("Unable to"));
});
test("No previous application permits the join form", async () => {
  assert.ok((await pageHarness("src/app/partners/[roomId]/join/page.tsx").html()).includes("<form"));
});
test("Room host never receives a request option", async () => {
  const html = await pageHarness("src/app/partners/[roomId]/page.tsx", { host: true }).html(); assert.ok(html.includes("Your Room")); assert.ok(!html.includes("Request to Join"));
});

const card = compile("src/components/partners/partner-room-card.tsx", name => {
  if (name === "react/jsx-runtime") return require(name);
  return { LinkButton: ({ children, href }) => React.createElement("a", { href }, children) };
}).PartnerRoomCard;
for (const status of ["pending", "accepted", "rejected", "withdrawn"]) test("Directory card blocks " + status, () => {
  const html = renderToStaticMarkup(React.createElement(card, { room, applicationStatus: status, canRequest: true }));
  assert.ok(!html.includes("Request to Join"));
  assert.ok(html.includes(status[0].toUpperCase() + status.slice(1)));
});
test("Directory card fails closed when history is unverified", () => {
  assert.ok(!renderToStaticMarkup(React.createElement(card, { room, canRequest: false })).includes("Request to Join"));
});

function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
for (const file of ["src/app/partners/[roomId]/page.tsx", "src/app/partners/[roomId]/join/page.tsx"]) {
  test(file + " account switch clears old history and discards delayed responses", async () => {
    const old = deferred();
    const h = pageHarness(file, { lookup: ({ identity }) => identity === "viewer" ? old.promise : Promise.resolve({ id: "new", status: "rejected" }) });
    await h.html(); h.switchUser("other");
    assert.ok((await h.html()).includes("Rejected"));
    old.resolve({ id: "old", status: "accepted" });
    const html = await h.html(); assert.ok(html.includes("Rejected")); assert.ok(!html.includes("Accepted"));
    h.unmount(); assert.equal(h.listeners, 0);
  });
  test(file + " refreshes on focus and retries failed history", async () => {
    const options = {}; const h = pageHarness(file, options);
    await h.html(); options.fail = true; h.focus();
    const failed = await h.html(); assert.ok(!failed.includes("<form")); assert.ok(failed.includes("Unable to"));
    options.fail = false; options.status = "withdrawn"; h.retry();
    assert.ok((await h.html()).includes("Withdrawn"));
    h.unmount(); assert.equal(h.listeners, 0);
  });
}
for (const reject of [false, true]) test("Submission " + (reject ? "error" : "success") + " cannot affect another room", async () => {
  const result = deferred(); const h = pageHarness("src/app/partners/[roomId]/join/page.tsx", { submit: () => result.promise });
  await h.fill(); const pending = h.submit(); await new Promise(resolve => setImmediate(resolve));
  h.navigate("another-room"); await h.html();
  if (reject) result.reject(Error("Old room error")); else result.resolve("created");
  await pending; const html = await h.html();
  assert.ok(html.includes("<form")); assert.ok(!html.includes("Application submitted")); assert.ok(!html.includes("Old room error"));
});
test("Submission completion after unmount performs no state updates", async () => {
  const result = deferred(); const h = pageHarness("src/app/partners/[roomId]/join/page.tsx", { submit: () => result.promise });
  await h.fill(); const pending = h.submit(); await new Promise(resolve => setImmediate(resolve));
  h.unmount(); result.resolve("created"); await pending;
  assert.equal(h.writesAfterUnmount, 0); assert.equal(h.listeners, 0);
});
for (const fail of [false, true]) test("Concurrent duplicate refresh " + (fail ? "fails closed" : "shows actual status"), async () => {
  let concurrent = false;
  const h = pageHarness("src/app/partners/[roomId]/join/page.tsx", {
    lookup: async () => { if (!concurrent) return null; if (fail) throw Error("History unavailable"); return { id: "existing", status: "accepted" }; },
    submit: async () => { concurrent = true; throw new Error(data.DUPLICATE_ROOM_APPLICATION_MESSAGE); },
  });
  await h.fill(); await h.submit(); const html = await h.html();
  assert.ok(!html.includes("<form"));
  assert.ok(html.includes(fail ? "status could not be verified" : "Accepted"));
  assert.equal(h.submits, 1);
});
test("Normal test script includes duplicate-application regression coverage", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  assert.ok(pkg.scripts.test.split(/\s+/).includes("tests/partner-room-duplicate-application.test.cjs"));
});

test("Directory shows a request while accepted additional-member capacity remains", () => {
  const html = renderToStaticMarkup(React.createElement(card, { room, canRequest: true }));
  assert.ok(html.includes("Request to Join")); assert.ok(!html.includes("Room Full"));
});
for (const memberCount of [3, 4]) test("Directory full badge is non-interactive at membership count " + memberCount, () => {
  const html = renderToStaticMarkup(React.createElement(card, { room: { ...room, memberCount }, canRequest: true }));
  assert.match(html, /<span role="status"[^>]*>Room Full<\/span>/);
  assert.ok(!html.includes("Request to Join"));
  assert.ok(!html.includes("Additional Members Remaining:"));
});
for (const status of ["pending", "rejected", "withdrawn"]) test(status + " applications do not consume accepted-member capacity", () => {
  const html = renderToStaticMarkup(React.createElement(card, { room, applicationStatus: status, canRequest: true }));
  assert.ok(html.includes("Accepted Participants: 0"));
  assert.ok(html.includes("Additional Members Remaining: 2"));
  assert.ok(!html.includes("Room Full"));
});
for (const status of ["pending", "accepted", "rejected", "withdrawn"]) test(status + " remains visible alongside full capacity", () => {
  const html = renderToStaticMarkup(React.createElement(card, { room: { ...room, memberCount: 3 }, applicationStatus: status, canRequest: true }));
  assert.ok(html.includes(status[0].toUpperCase() + status.slice(1)));
  assert.ok(html.includes("Room Full")); assert.ok(!html.includes("Request to Join"));
});
test("Owner keeps Your Room even when full", () => {
  const html = renderToStaticMarkup(React.createElement(card, { room: { ...room, memberCount: 3 }, hosted: true, canRequest: true }));
  assert.ok(html.includes("Your Room")); assert.ok(html.includes("Room Full")); assert.ok(!html.includes("Request to Join"));
});
for (const memberCount of [1, 3]) test("Explicitly closed room is not labelled full or offered a request: " + memberCount, () => {
  const html = renderToStaticMarkup(React.createElement(card, { room: { ...room, memberCount, isOpen: false }, canRequest: true }));
  assert.ok(!html.includes("Room Full")); assert.ok(!html.includes("Request to Join"));
});
test("Full badge dark amber and white text meet normal-text contrast", () => {
  const html = renderToStaticMarkup(React.createElement(card, { room: { ...room, memberCount: 3 } }));
  assert.match(html, /bg-\[#92400E\] text-white/);
  const channels = [0x92, 0x40, 0x0e].map(value => value / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  assert.ok(1.05 / (luminance + 0.05) >= 4.5);
});

test("Non-BRAC accounts cannot read application history or submit through data helpers", async () => {
  for (const fn of [data.getOwnRoomApplication, data.submitRoomApplication]) {
    const c = client();
    c.auth.getUser = async () => ({ data: { user: { id: "outsider", email: "outsider@example.test", is_anonymous: false, email_confirmed_at: "2026-11-01" } }, error: null });
    c.from = () => { throw Error("Unauthorized table access"); };
    c.rpc = async () => { throw Error("Unauthorized RPC access"); };
    await assert.rejects(fn(c, fn === data.getOwnRoomApplication ? "room" : { roomId: "room" }), error => error.code === "EMAIL_INELIGIBLE");
  }
});


test("Room details hides zero capacity while retaining memberships and application status", async () => {
  const h = pageHarness("src/app/partners/[roomId]/page.tsx", { room: { memberCount: 3 }, status: "accepted" });
  const html = await h.html();
  assert.ok(html.includes("Room Full"));
  assert.ok(!html.includes("Available additional places:"));
  assert.ok(html.includes("Accepted"));
  assert.ok(!html.includes("Request to Join"));
  h.unmount();
});


test("Acceptance retains server-side member-only capacity check before membership creation", () => {
  const migration = fs.readFileSync(path.join(root, "supabase/migrations/20261105120000_brac_email_eligibility.sql"), "utf8");
  const start = migration.indexOf("CREATE OR REPLACE FUNCTION public.decide_room_application");
  const body = migration.slice(start, migration.indexOf("$$;", start));
  assert.ok(start >= 0);
  assert.match(body, /membership_role = 'member'/);
  const capacity = body.indexOf("IF v_members >= v_room.additional_members_needed");
  assert.ok(capacity > 0 && capacity < body.indexOf("INSERT INTO public.room_memberships"));
  assert.ok(body.includes("RAISE EXCEPTION 'room has no remaining capacity'"));
});
