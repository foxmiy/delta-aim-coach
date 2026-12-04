var assert = require("assert");
var N = require("../js/notes.js");

assert.deepStrictEqual(N.splitNotes(""), []);
assert.deepStrictEqual(N.splitNotes("眼睛盯头。开火和压同时起；只看落点密不密。"), [
  "眼睛盯头",
  "开火和压同时起",
  "只看落点密不密",
]);

var items = N.labeledNoteItems([
  { name: "只跟不打", notes: "眼睛始终在靶头，准星用余光。是跟住不是去追。" },
  { name: "开火跟住", notes: "开火时眼睛仍在头上，不要改去看弹孔。" },
]);
assert.strictEqual(items[0], "只跟不打：眼睛始终在靶头，准星用余光");
assert.ok(items.some(function (x) { return x.indexOf("开火跟住：") === 0; }));
assert.ok(items.every(function (x) { return /：/.test(x); }));

assert.deepStrictEqual(N.withLoopClone(["a"]), ["a"]);
assert.deepStrictEqual(N.withLoopClone(["a", "b"]), ["a", "b", "a"]);

assert.strictEqual(N.nextMarqueeIndex(0, 3, true), 1);
assert.strictEqual(N.nextMarqueeIndex(1, 3, true), 2);
assert.strictEqual(N.nextMarqueeIndex(2, 3, true), 0);
assert.strictEqual(N.shouldSnapToStart(2, 3, true), true);
assert.strictEqual(N.shouldSnapToStart(1, 3, true), false);

console.log("notes tests ok");
