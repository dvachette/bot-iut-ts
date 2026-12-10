import { test } from "node:test";
import assert from "node:assert/strict";
import { subscribe, subscribersOf, unsubscribe, type SubscriptionStore } from "./subscriptions";

const ALL = { daily: true, weekly: true, changes: true };

test("subscribe merges groups without duplicates and updates kinds", () => {
    let store: SubscriptionStore = {};
    store = subscribe(store, "u1", ["G2"], ALL);
    store = subscribe(store, "u1", ["G1", "G2"], { daily: false, weekly: true, changes: true });
    assert.deepEqual(store.u1, { groups: ["G1", "G2"], daily: false, weekly: true, changes: true });
});

test("unsubscribe removes one group, then the member when no group is left", () => {
    let store = subscribe({}, "u1", ["G1", "G2"], ALL);
    store = unsubscribe(store, "u1", "G1");
    assert.deepEqual(store.u1.groups, ["G2"]);
    store = unsubscribe(store, "u1", "G2");
    assert.equal(store.u1, undefined);
});

test("unsubscribe with null removes every group", () => {
    const store = unsubscribe(subscribe({}, "u1", ["G1", "G2"], ALL), "u1", null);
    assert.deepEqual(store, {});
});

test("subscribersOf filters by group and kind", () => {
    let store = subscribe({}, "u1", ["G1"], ALL);
    store = subscribe(store, "u2", ["G1"], { daily: false, weekly: true, changes: false });
    store = subscribe(store, "u3", ["G2"], ALL);
    assert.deepEqual(subscribersOf(store, "G1", "daily"), ["u1"]);
    assert.deepEqual(subscribersOf(store, "G1", "weekly"), ["u1", "u2"]);
    assert.deepEqual(subscribersOf(store, "G2", "changes"), ["u3"]);
});
