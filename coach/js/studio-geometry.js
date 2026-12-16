(function (root) {
  function quad(pos, nor, normal, verts) {
    [0, 2, 1, 0, 3, 2].forEach(function (i) {
      pos.push.apply(pos, verts[i]);
      nor.push.apply(nor, normal);
    });
  }
  function appendBox(pos, nor, cx, yMid, cz, sx, sy, sz) {
    var x0 = cx-sx/2, x1 = cx+sx/2;
    var y0 = yMid-sy/2, y1 = yMid+sy/2;
    var z0 = cz-sz/2, z1 = cz+sz/2;
    quad(pos,nor,[0,1,0],[[x0,y1,z0],[x1,y1,z0],[x1,y1,z1],[x0,y1,z1]]);
    quad(pos,nor,[0,-1,0],[[x0,y0,z1],[x1,y0,z1],[x1,y0,z0],[x0,y0,z0]]);
    quad(pos,nor,[0,0,1],[[x0,y0,z1],[x0,y1,z1],[x1,y1,z1],[x1,y0,z1]]);
    quad(pos,nor,[0,0,-1],[[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[x0,y0,z0]]);
    quad(pos,nor,[1,0,0],[[x1,y0,z1],[x1,y1,z1],[x1,y1,z0],[x1,y0,z0]]);
    quad(pos,nor,[-1,0,0],[[x0,y0,z0],[x0,y1,z0],[x0,y1,z1],[x0,y0,z1]]);
  }
  function groundMesh(g) {
    var pos=[], nor=[];
    if (!g || !g.groundHeights) return {pos:pos,nor:nor};
    var size=g.cell, ox=g.originX, oz=g.originY;
    function height(c,r) {
      if(c<0||r<0||c>=g.cols||r>=g.rows||!g.cells[r*g.cols+c]) return 0;
      return g.groundHeights[r*g.cols+c]||0;
    }
    for(var r=0;r<g.rows;r++) for(var c=0;c<g.cols;c++) {
      if(!g.cells[r*g.cols+c]) continue;
      var h=height(c,r), x=ox+c*size, z=oz+r*size, xx=x+size, zz=z+size;
      quad(pos,nor,[0,1,0],[[x,h,z],[xx,h,z],[xx,h,zz],[x,h,zz]]);
      var lo=height(c,r+1);
      if(h>lo) quad(pos,nor,[0,0,1],[[x,lo,zz],[x,h,zz],[xx,h,zz],[xx,lo,zz]]);
      lo=height(c,r-1);
      if(h>lo) quad(pos,nor,[0,0,-1],[[xx,lo,z],[xx,h,z],[x,h,z],[x,lo,z]]);
      lo=height(c+1,r);
      if(h>lo) quad(pos,nor,[1,0,0],[[xx,lo,zz],[xx,h,zz],[xx,h,z],[xx,lo,z]]);
      lo=height(c-1,r);
      if(h>lo) quad(pos,nor,[-1,0,0],[[x,lo,z],[x,h,z],[x,h,zz],[x,lo,zz]]);
    }
    return {pos:pos,nor:nor};
  }
  var api={appendBox:appendBox,groundMesh:groundMesh};
  root.StudioGeometry=api;
  if(typeof module!=="undefined"&&module.exports) module.exports=api;
})(typeof window!=="undefined"?window:globalThis);
