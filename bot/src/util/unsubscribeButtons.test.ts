import { test } from "node:test";
import assert from "node:assert/strict";
import { buildUnsubscribeRow, parseUnsubscribeCustomId, unsubscribeCustomId } from "./unsubscribeButtons";

const GUILD = "123456789012345678";

test("custom ids round-trip, including group names with colons", () => {
    for (const group of [null, "G1", "TP:A"]) {
        assert.deepEqual(parseUnsubscribeCustomId(unsubscribeCustomId({ guildId: GUILD, group })), { guildId: GUILD, group });
    }
});

test("foreign ids and unsafe guild ids are rejected", () => {
    assert.equal(parseUnsubscribeCustomId("groupSelectMenu:0"), null);
    assert.equal(parseUnsubscribeCustomId("unsubscribe:../../etc"), null);
    assert.equal(parseUnsubscribeCustomId("unsubscribe:"), null);
});

test("the group button is dropped when its id would exceed Discord's limit", () => {
    assert.equal(buildUnsubscribeRow(GUILD, "G1").components.length, 2);
    assert.equal(buildUnsubscribeRow(GUILD, "x".repeat(90)).components.length, 1);
    assert.equal(buildUnsubscribeRow(GUILD, null).components.length, 1);
});
