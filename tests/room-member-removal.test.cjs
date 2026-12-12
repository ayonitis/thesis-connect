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
  }).outputText, { module: unit, exports: unit.exports, URL, Error, process: { env: { NODE_ENV: "test" } }, require: resolve, ...globals });
  return unit.exports;
}
function load(file) {
  return compile(file, name => {
    if (name.startsWith("@/")) return load("src/" + name.slice(2) + ".ts");
    if (name.startsWith(".")) return load(path.posix.join(path.posix.dirname(file), name) + ".ts");
    throw Error("Unexpected dependency " + name);
  });
}
const data = load("src/lib/data/partner-rooms.ts");
function client({ eligible = true, email = "student@g.bracu.ac.bd", rpcError = null } = {}) {
  const calls = [];
  return { calls, auth: { getUser: async () => ({ data: { user: { id: "host", email, is_anonymous: false, email_confirmed_at: "2026-11-01" } }, error: null }) },
    rpc: async (name, args) => { calls.push([name, args]); return name === "current_user_is_brac_eligible" ? { data: eligible, error: null } : { data: null, error: rpcError }; },
  };
}
test("Removal uses only room and membership IDs with normal BRAC verification", async () => {
  const c = client(); await data.removeOwnRoomMember(c, "room", "member");
  assert.equal(c.calls[0][0], "current_user_is_brac_eligible");
  assert.deepEqual(JSON.parse(JSON.stringify(c.calls[1])), ["remove_own_room_member", { p_room_id: "room", p_membership_id: "member" }]);
});
test("Ineligible and non-BRAC callers never reach removal", async () => {
  for (const options of [{ eligible: false }, { email: "outside@example.test" }]) {
    const c = client(options); await assert.rejects(data.removeOwnRoomMember(c, "room", "member"));
    assert.ok(!c.calls.some(([name]) => name === "remove_own_room_member"));
  }
});
test("Removal permission errors use safe messages without raw database details", async () => {
  await assert.rejects(data.removeOwnRoomMember(client({ rpcError: { code: "42501", message: "private internal details" } }), "room", "member"), error => error.message.includes("permission") && !error.message.includes("private"));
});
const fixture = { id: "room", title: "Test room", description: "Research", isOpen: true, expectedDepartment: "CSE", expectedCgpaMin: 0, expectedCgpaMax: 4, minCompletedCredits: 0, additionalMembersNeeded: 1,
  memberCount: 2, remainingCapacity: 0, pendingApplications: [], decidedApplications: [{ id: "app", applicantDisplayName: "Member", status: "accepted", whyJoin: "Target accepted application detail" }],
  acceptedMembers: [{ id: "member", applicationId: "app", applicantDisplayName: "Member", department: "CSE", contactLink: "https://example.test/contact" }] };
function harness({ confirmed = true, failure = false, student = false, initiallyRemoved = false, isOpen = true } = {}) {
  const slots = [], effects = []; let cursor = 0, tree, removals = 0, confirms = 0, dashboardLoads = 0, removed = initiallyRemoved;
  const hooks = {
    useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], value => { slots[i] = typeof value === "function" ? value(slots[i]) : value; }]; },
    useRef(initial) { const i = cursor++; if (!(i in slots)) slots[i] = { current: initial }; return slots[i]; },
    useCallback: fn => fn,
    useEffect(fn) { const i = cursor++; if (!(i in slots)) { slots[i] = true; effects.push(fn); } },
  };
  const dummy = ({ children, href }) => React.createElement(href ? "a" : "div", { href }, children);
  const Page = compile("src/app/partners/my-rooms/page.tsx", name => {
    if (name === "react") return hooks;
    if (name === "react/jsx-runtime") return require(name);
    if (name === "@/lib/supabase/client") return { createClient: () => ({}) };
    if (name === "@/lib/data/partner-rooms") return {
      listOwnRoomApplications: async () => student ? [
        ...(!removed ? [{ id: "app", roomId: "room", roomTitle: "Target applied room", status: "accepted", department: "CSE", cgpa: 3.5, completedCredits: 90, whyJoin: "Target own application detail", createdAt: "2026-12-01" }] : []),
        { id: "other", roomId: "other-room", roomTitle: "Other applied room", status: "accepted", department: "CSE", cgpa: 3.5, completedCredits: 90, whyJoin: "Unrelated application detail", createdAt: "2026-12-01" },
      ] : [],
      listHostedRoomDashboards: async () => { dashboardLoads++; return student ? [] : [{ ...fixture, isOpen, ...(removed ? { acceptedMembers: [], decidedApplications: [], memberCount: 1, remainingCapacity: 1 } : {}) }]; },
      removeOwnRoomMember: async (_c, roomId, membershipId) => { assert.equal(roomId, "room"); assert.equal(membershipId, "member"); removals++; if (failure) throw Error("Removal failed"); removed = true; },
    };
    return { Footer: dummy, PageHeader: dummy, Button: dummy, LinkButton: dummy };
  }, { window: { confirm: () => { confirms++; return confirmed; } } }).default;
  function nodes(value, all = []) { if (Array.isArray(value)) value.forEach(v => nodes(v, all)); else if (React.isValidElement(value)) { all.push(value); nodes(value.props.children, all); } return all; }
  return {
    async html() { for (let i = 0; i < 4; i++) { cursor = 0; tree = Page(); while (effects.length) effects.shift()(); await new Promise(resolve => setImmediate(resolve)); } return renderToStaticMarkup(tree); },
    click() { return nodes(tree).find(node => node.props.children === "Remove participant").props.onClick(); },
    get removals() { return removals; }, get confirms() { return confirms; }, get dashboardLoads() { return dashboardLoads; },
  };
}
test("Cancelled confirmation performs no removal or dashboard refresh", async () => {
  const h = harness({ confirmed: false }); await h.html(); h.click(); await h.html(); assert.equal(h.removals, 0); assert.equal(h.confirms, 1); assert.equal(h.dashboardLoads, 1);
});
test("Confirmed removal refreshes capacity and removes both active member and application decision", async () => {
  const h = harness(); const before = await h.html(); assert.ok(before.includes("Remove participant")); h.click(); const after = await h.html();
  assert.equal(h.removals, 1); assert.equal(h.dashboardLoads, 2); assert.ok(!after.includes("Remove participant")); assert.ok(!after.includes("Target accepted application detail")); assert.ok(after.includes("Remaining capacity:</span> 1"));
});
test("Failed removal keeps accepted member and shows error", async () => {
  const h = harness({ failure: true }); await h.html(); h.click(); const html = await h.html(); assert.ok(html.includes("Removal failed")); assert.ok(html.includes("Remove participant")); assert.ok(html.includes("Target accepted application detail")); assert.equal(h.dashboardLoads, 1);
});
test("Rapid repeated removal clicks invoke one confirmation and one RPC", async () => {
  const h = harness(); await h.html(); h.click(); h.click(); await h.html(); assert.equal(h.removals, 1); assert.equal(h.confirms, 1);
});
const sql = fs.readFileSync(path.join(root, "supabase/migrations/20261213120000_remove_member_and_application.sql"), "utf8").replace(/--[^\n]*/g, "");
test("Replacement SQL requires actual owner and BRAC eligibility before scoped deletion", () => {
  assert.match(sql, /v_user IS NULL OR public\.current_user_is_brac_eligible\(\) IS DISTINCT FROM true/);
  assert.match(sql, /WHERE id = p_room_id AND host_user_id = v_user\s+FOR UPDATE/);
  assert.match(sql, /membership\.id = p_membership_id[\s\S]*membership\.room_id = p_room_id[\s\S]*membership\.membership_role = 'member'/);
  assert.match(sql, /application\.room_id = membership\.room_id[\s\S]*application\.applicant_user_id = membership\.user_id[\s\S]*application\.status = 'accepted'/);
  assert.doesNotMatch(sql, /is_admin|OR.*host_user_id|UPDATE public\.|DELETE FROM public\.(?!room_memberships|room_join_applications)|ALTER TABLE|CREATE POLICY/i);
  assert.match(sql, /membership\.user_id <> v_user/);
  assert.equal((sql.match(/FOR UPDATE/g) || []).length, 1);
});
test("Draft function grants authenticated-only execute with trusted owner and search path", () => {
  assert.match(sql, /SET search_path = pg_catalog, pg_temp/); assert.match(sql, /OWNER TO postgres/);
  assert.match(sql, /FROM PUBLIC, anon, authenticated, service_role/); assert.match(sql, /GRANT EXECUTE[\s\S]*TO authenticated/);
});

test("Student refresh drops deleted application while preserving another room's application", async () => {
  const before = await harness({ student: true }).html();
  assert.ok(before.includes("Target applied room")); assert.ok(before.includes("Other applied room"));
  const after = await harness({ student: true, initiallyRemoved: true }).html();
  assert.ok(!after.includes("Target applied room")); assert.ok(!after.includes("Target own application detail")); assert.ok(after.includes("Other applied room"));
});
test("A deliberately closed room stays closed after member and application removal", async () => {
  const h = harness({ isOpen: false }); assert.ok((await h.html()).includes("Closed")); h.click();
  const html = await h.html(); assert.ok(html.includes("Closed")); assert.ok(html.includes("Remaining capacity:</span> 1"));
});
test("SQL binds the application to the actual deleted membership and orders both deletes", () => {
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.remove_own_room_member\(p_room_id uuid, p_membership_id uuid\)/);
  assert.match(sql, /RETURNING membership\.application_id, membership\.user_id\s+INTO v_application_id, v_applicant_user_id/);
  const first = sql.indexOf("DELETE FROM public.room_memberships");
  const second = sql.indexOf("DELETE FROM public.room_join_applications");
  assert.ok(first >= 0 && second > first);
  assert.match(sql.slice(first, second), /IF NOT FOUND THEN\s+RAISE EXCEPTION/);
  assert.match(sql.slice(second), /application\.id = v_application_id[\s\S]*application\.room_id = p_room_id[\s\S]*application\.applicant_user_id = v_applicant_user_id[\s\S]*application\.status = 'accepted';\s+IF NOT FOUND THEN\s+RAISE EXCEPTION/);
});
test("SQL propagates either deletion failure instead of committing partial removal", () => {
  assert.match(sql, /^\s*BEGIN;/); assert.match(sql, /COMMIT;\s*$/);
  assert.equal((sql.match(/DELETE FROM public\./g) || []).length, 2);
  assert.doesNotMatch(sql, /EXCEPTION\s+WHEN|COMMIT[\s\S]*DELETE FROM|ROLLBACK TO|ON CONFLICT/i);
});
test("Dependency definitions scope CASCADE contacts and notifications to application IDs", () => {
  const schema = fs.readFileSync(path.join(root, "supabase/migrations/20261028190000_phase_2b_schema.sql"), "utf8");
  const notifications = fs.readFileSync(path.join(root, "supabase/migrations/20261114120000_room_notifications.sql"), "utf8");
  assert.match(schema, /application_id uuid primary key references public\.room_join_applications\(id\) on delete cascade/);
  assert.match(schema, /application_id uuid unique references public\.room_join_applications\(id\) on delete restrict/);
  assert.match(notifications, /application_id uuid NOT NULL\s+REFERENCES public\.room_join_applications\(id\) ON DELETE CASCADE/);
  assert.doesNotMatch(sql, /DELETE FROM public\.(room_notifications|room_application_private_details)/);
});
