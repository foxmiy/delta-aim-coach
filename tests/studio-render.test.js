var assert = require("assert");
var fs = require("fs");
var vm = require("vm");
var path = require("path");
// Exercise the production function even before it is extracted into a helper.
var source = fs.readFileSync(path.join(__dirname, "../js/studio.js"), "utf8");
var G;
if (source.indexOf("StudioGeometry") >= 0) G = require("../js/studio-geometry.js");
else {
  var start = source.indexOf("  function appendBox(");
  var end = source.indexOf("  function meshFromBuffers(", start);
  G = vm.runInNewContext("(function(){" + source.slice(start, end) + ";return {appendBox:appendBox};})()");
}
function outward(pos, nor) {
  for (var i = 0; i < pos.length; i += 9) {
    var a = pos.slice(i, i + 3), b = pos.slice(i + 3, i + 6), c = pos.slice(i + 6, i + 9);
    var u = b.map(function (v, j) { return v - a[j]; });
    var v = c.map(function (v, j) { return v - a[j]; });
    var n = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]];
    assert.ok(n.reduce(function (s, x, j) { return s + x * nor[i + j]; }, 0) > 0, "triangle winding follows outward normal " + i/9);
  }
}
var p = [], n = [];
G.appendBox(p, n, 2, 3, 4, 1, 2, 3);
assert.strictEqual(p.length, 108);
outward(p, n);
var floor = G.groundMesh({originX:2,originY:3,cell:1,cols:3,rows:1,cells:[1,1,0],groundHeights:[0,.6,0]});
outward(floor.pos, floor.nor);
var area = 0;
for (var i=0;i<floor.pos.length;i+=9) {
  if (floor.nor[i+1] !== 1) continue;
  var a=floor.pos.slice(i,i+3),b=floor.pos.slice(i+3,i+6),c=floor.pos.slice(i+6,i+9);
  area+=Math.abs((b[0]-a[0])*(c[2]-a[2])-(c[0]-a[0])*(b[2]-a[2]))/2;
  assert.ok(a[0]<4 && b[0]<=4 && c[0]<=4,"no garden floor");
  assert.ok([0,.6].indexOf(a[1])>=0,"real floor elevation");
}
assert.strictEqual(area,2,"all and only occupied cells have opaque floor tops");
console.log("studio-render tests ok");
