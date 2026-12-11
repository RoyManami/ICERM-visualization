'use strict';
const G = Geometry;
const near = (a,b) => Math.abs(a-b)<1e-8;
function assert(condition,message) {
  if (!condition) throw new Error(message);
}
const distance = (a,b) => Math.hypot(...G.sub(a,b));
const sizes = [[4,6,4],[8,12,6],[6,12,8],[20,30,12],[12,30,20],[60,90,32]];
let cases=0, overlappingCases=0, flatCases=0;
Object.entries(G.catalog).forEach(([name,solid],index) => {
  const {vertices,edges,faces,normals,primal,dual} = solid;
  const [v,e,f] = sizes[index];
  assert(vertices.length===v && edges.length===e && faces.length===f && v-e+f===2,name+' mesh size');
  const edgeLength = distance(vertices[edges[0].a],vertices[edges[0].b]);
  for (const edge of edges) {
    assert(edge.faces.length===2,name+' edge incidence');
    assert(near(distance(vertices[edge.a],vertices[edge.b]),edgeLength),name+' equal edge lengths');
    const [a,b] = edge.faces.map(i => {
      const face=faces[i], j=face.indexOf(edge.a);
      return face[(j+1)%face.length]===edge.b;
    });
    assert(a!==b,name+' winding');
  }
  faces.forEach((face,i) => {
    const anchor=vertices[face[0]];
    face.forEach(j => assert(near(G.dot(G.sub(vertices[j],anchor),normals[i]),0),name+' planar face'));
    vertices.forEach(p => assert(G.dot(G.sub(p,anchor),normals[i])<1e-8,name+' convexity'));
  });

  function spanning(graph,selected,size) {
    assert(selected.size===size-1,name+' tree edge count');
    const visit=[0], seen=new Set(visit);
    for (let i=0;i<visit.length;i++) {
      graph[visit[i]].forEach(({to,edge}) => {
        if (selected.has(edge) && !seen.has(to)) { seen.add(to); visit.push(to); }
      });
    }
    assert(seen.size===size,name+' disconnected tree');
  }

  function check(method,graph,start,direction) {
    const result = G.unfolding(solid,method,graph,start,direction);
    const keep = new Set(result.hinges.map(link => link.edge));
    spanning(primal,result.cut,v);
    spanning(dual,keep,f);
    edges.forEach(edge => assert(result.cut.has(edge)!==keep.has(edge),name+' complement'));
    if (method==='steepest') {
      const highest = vertices.reduce((best,p,i) => G.dot(p,result.direction)>G.dot(vertices[best],result.direction) ? i : best,0);
      primal.forEach((neighbors,i) => {
        if (i===highest) return;
        const slope = ({to}) => G.dot(G.unit(G.sub(vertices[to],vertices[i])),result.direction);
        const best = neighbors.reduce((a,b) => slope(a)>=slope(b) ? a : b);
        assert(slope(best)>0 && result.cut.has(best.edge),name+' steepest ascent');
      });
    }
    for (const t of [0,.25,.65,1]) {
      const pose=result.pose(t);
      faces.forEach((face,i) => {
        face.forEach((vertex,j) => {
          if (!t) assert(distance(vertices[vertex],pose[i][j])<1e-8,name+' closed pose');
          face.forEach((other,k) => assert(near(distance(pose[i][j],pose[i][k]),distance(vertices[vertex],vertices[other])),name+' rigid panel'));
        });
        if (t===1) {
          const normal=normals[result.faceRoot], a=pose[result.faceRoot][0];
          pose[i].forEach(p => assert(near(G.dot(G.sub(p,a),normal),0),name+' flat pose'));
          const [p,q,r]=pose[i];
          assert(near(G.dot(G.unit(G.cross(G.sub(q,p),G.sub(r,p))),normal),1),name+' flat outward normals');
        }
      });
      result.hinges.forEach(({from,to,edge}) => {
        [edge.a,edge.b].forEach(vertex => assert(distance(pose[from][faces[from].indexOf(vertex)],pose[to][faces[to].indexOf(vertex)])<1e-8,name+' hinge continuity'));
      });
    }
    if (G.overlaps(result.panels).pairs) overlappingCases++;
    else flatCases++;
    cases++;
  }

  for (const method of ['bfs','dfs']) {
    vertices.forEach((_,i) => check(method,'cut',i));
    faces.forEach((_,i) => check(method,'keep',i));
  }
  for (const direction of [[1,0,0],[0,1,0],[0,0,1],[1,1,1],[-1,-1,-1],[.2,.7,.5]]) {
    check('steepest','cut',0,direction);
  }
});

const square = (x,y,s=1) => [[x,y],[x+s,y],[x+s,y+s],[x,y+s]];
const base=square(0,0);
for (const [panel,expected] of [[square(.5,.5),.25],[square(.1,.1,.2),.04],[square(0,0),1],[square(2,0),0],[square(1,0),0],[square(1,1),0]]) {
  assert(near(G.intersectionArea(base,panel),expected),'polygon intersection area');
  assert(G.overlaps([base,panel]).pairs===Number(expected>0),'overlap classification');
}
assert(overlappingCases && flatCases,'catalog should exercise both overlap outcomes');
print(cases+' unfoldings verified ('+overlappingCases+' overlapping, '+flatCases+' overlap-free).');
