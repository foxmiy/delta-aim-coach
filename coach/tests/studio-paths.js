var E = require("../js/studio-engine.js");

function walkPath(map, points) {
  var session = E.createSession("west-hold");
  session.map = map;
  var op = session.ops[0];
  op.x = points[0].x;
  op.y = points[0].y;
  op.pose = "stand";
  op.standZ = E.groundZAt(map, op.x, op.y);
  if (E.blockedAt(map, op.x, op.y, .12)) return false;
  for (var i = 1; i < points.length; i++) {
    var target = points[i];
    for (var frame = 0; frame < 100; frame++) {
      var distance = Math.hypot(target.x-op.x, target.y-op.y);
      if (distance < .002) break;
      op.view = Math.atan2(target.y-op.y, target.x-op.x);
      E.applyInput(session, op, {fwd:1}, Math.min(.016, distance/1.7));
    }
    if (Math.hypot(target.x-op.x, target.y-op.y) > .01 || op.pose !== "stand") return false;
  }
  return true;
}

function reachable(map, a, b, verifyWalk) {
  if (!a || !b || E.blockedAt(map,a.x,a.y,.12) || E.blockedAt(map,b.x,b.y,.12)) return false;
  var g = map.grid;
  function cell(p) {
    return [Math.floor((p.x-g.originX)/g.cell), Math.floor((p.y-g.originY)/g.cell)];
  }
  var start=cell(a), goal=cell(b), seen=new Uint8Array(g.rows*g.cols), q=[start], qi=0;
  seen[start[1]*g.cols+start[0]]=1;
  while (qi<q.length) {
    var cur=q[qi++];
    if (cur[0]===goal[0] && cur[1]===goal[1]) {
      if (!verifyWalk) return true;
      var points=[b];
      for (var step=cur; step; step=step[2]) points.push({x:g.originX+(step[0]+.5)*g.cell,y:g.originY+(step[1]+.5)*g.cell});
      points.push(a);
      return walkPath(map,points.reverse());
    }
    [[1,0],[-1,0],[0,1],[0,-1]].forEach(function (d) {
      var c=cur[0]+d[0],r=cur[1]+d[1],i=r*g.cols+c;
      if (c<0 || r<0 || c>=g.cols || r>=g.rows || seen[i]) return;
      var x=g.originX+(c+.5)*g.cell,y=g.originY+(r+.5)*g.cell;
      if (E.blockedAt(map,x,y,.12)) return;
      var px=g.originX+(cur[0]+.5)*g.cell,py=g.originY+(cur[1]+.5)*g.cell;
      if (Math.abs(E.groundZAt(map,x,y)-E.groundZAt(map,px,py))>.24) return;
      seen[i]=1;
      q.push([c,r,cur]);
    });
  }
  return false;
}
module.exports={reachable:reachable,walkPath:walkPath};
