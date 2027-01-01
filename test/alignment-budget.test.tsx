import React from "react";
import {test} from "node:test";
import assert from "node:assert/strict";
import {renderToStaticMarkup} from "react-dom/server";
import {FancyDiff, type FancyDiffProps, type DiffSource} from "../src/index";

const Component = FancyDiff as React.ComponentType<FancyDiffProps & {maxLcsCells?: number}>;
const sources: DiffSource[] = [
  {before: "a\nb\na\nb", after: "b\na\nb\na"},
  {unified: "--- a/a\n+++ b/a\n@@ -1 +1 @@\n-a b c\n+c b a\n"},
];

for (const source of sources) {
  test(`viewer forwards a host's alignment budget for ${"unified" in source ? "patches" : "documents"}`, () => {
    let equalRegion = false;
    const types: string[] = [];
    renderToStaticMarkup(<Component source={source} maxLcsCells={0} renderHunk={({hunk}) => {
      types.push(hunk.type);
      equalRegion ||= hunk.type === "equal" || (hunk.segments ?? []).some(pair => [...pair.before,...pair.after].some(s => s.op === "equal"));
      return null;
    }} />);
    assert.equal(equalRegion, false);
    assert.deepEqual(types,["replace"]);
  });
}
