var assert = require("assert");
var path = require("path");
var dir = process.env.STUDIO_MAP_DIR || path.resolve(__dirname, "../js");
var catalog = require(path.join(dir, "studio-map-catalog.js"));
var seams = catalog.source.seams;
assert.strictEqual(catalog.source.roots.buoy.rootId, 38, "西侧必须使用用户指出的黄色楼内件，不能追加 root25");
assert.strictEqual(catalog.source.roots.black.rootId, 42, "东侧必须使用用户指出的白色楼内件，不能追加 root20/root15");
assert.strictEqual(seams.cuts.cells, 0, "不得为装配新切端盖或新开门");
assert.deepStrictEqual(seams.cuts.boxesViewMm, []);
assert.strictEqual(seams.cuts.excludedFromSourceQa, false);
["buoy", "black"].forEach(function (side) {
  var s = seams[side];
  var west = side === "buoy";
  assert.strictEqual(s.kind, "three-port-registration");
  assert.strictEqual(s.rotate, "none");
  assert.ok(Math.abs(s.tx + s.sourceFacadeX - s.targetFacadeX) < .001, "侧立面接在 root6 外侧");
  assert.ok(Math.abs(s.targetFacadeX - (west ? -56.0360031 : 56.0360031)) < .001);
  assert.ok(Math.abs(s.ty - (west ? -59.3 : 57.85)) < .051, "三口原位配准，不能接长廊远端");
  assert.strictEqual(s.ports.sourceSpansMm.length, 3);
  assert.strictEqual(s.ports.targetSpansMm.length, 3);
  assert.strictEqual(s.ports.measurement, "independent source intersections at 1.2m");
  s.ports.sourceSpansMm.forEach(function (span, i) {
    span.forEach(function (v, j) {
      assert.ok(Math.abs(v + s.ty - s.ports.targetSpansMm[i][j]) <= .5, "每个口的两端都必须对齐");
    });
  });
  assert.ok(s.ports.maxEndpointErrorMm <= .5, "容差单位是模型毫米，不是游戏世界毫米");
  assert.ok(s.zRangeWorldMm[0] < catalog.source.zFloorMm && s.zRangeWorldMm[1] > catalog.source.zFloorMm);
  assert.strictEqual(s.cropBoxesViewMm.length, 3, "侧接口、对应房间和楼梯口前的横向连接段分别裁取");
});
assert.strictEqual(seams.black.roomInteriorAvailable, false, "白色源房间封块不得伪称实测室内");
assert.ok(!catalog.landmarks.blackInterior, "不可把房间落点移到封块边缘走格");
assert.strictEqual(catalog.hits.blackInterior, false);
assert.ok(catalog.buildings[0].glass.length > 0, "扩展范围不能丢掉已有入口玻璃");
require("../js/studio-map-model.js");
var E = require("../js/studio-engine.js");
var paths = require("./studio-paths.js");
var map = E.createSession("west-hold").map;
var scale = 18.4/catalog.hallWmm;
function point(x,y) { return {x:2+(x+128-catalog.xmin)*scale,y:2+(y+128-catalog.ymin)*scale}; }
["buoy","black"].forEach(function (side) {
  var s=seams[side];
  s.ports.targetSpansMm.forEach(function (span,i) {
    var crosses=false;
    for (var y=span[0]+.7;y<span[1]-.7;y+=.25) {
      var a=point(s.targetFacadeX-1.4,y),b=point(s.targetFacadeX+1.4,y);
      if (paths.walkPath(map,[a,b]) && paths.walkPath(map,[b,a])) { crosses=true;break; }
    }
    assert.ok(crosses,side+" 接口 "+(i+1)+" 必须正常站姿双向连续通过");
  });
});
assert.ok(paths.reachable(map,map.landmarks.westLane,map.landmarks.buoyInterior,true),"西侧原廊可站立进入真实源房间");
assert.ok(paths.reachable(map,map.landmarks.westLane,map.landmarks.westStairApproach,true),"西侧原廊经横向连接段走到楼梯口前");
assert.ok(paths.reachable(map,map.landmarks.eastLane,map.landmarks.eastStairApproach,true),"东侧原廊经横向连接段走到楼梯口前");
var solidRoom=point(seams.black.tx-30,seams.black.ty+45);
assert.ok(E.blockedAt(map,solidRoom.x,solidRoom.y,.12),"东侧房间封块保留，不挖空换取通行通过");
console.log("studio-assembly tests ok: six standing bidirectional ports, west room, both stair approaches; east room unavailable");
