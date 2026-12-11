'use strict';
const Geometry = (() => {
  const add = (a,b) => a.map((v,i) => v+b[i]);
  const sub = (a,b) => a.map((v,i) => v-b[i]);
  const scale = (a,s) => a.map(v => v*s);
  const dot = (a,b) => a.reduce((s,v,i) => s+v*b[i],0);
  const cross = ([x,y,z],[u,v,w]) => [y*w-z*v,z*u-x*w,x*v-y*u];
  const unit = a => scale(a,1/Math.hypot(...a));
  const mean = points => scale(points.reduce(add),1/points.length);
  const edgeKey = (a,b) => a<b ? a+','+b : b+','+a;
  const identity = [0,0,0,1];
  const multiply = (a,b) => {
    const [x,y,z] = add(add(scale(b,a[3]),scale(a,b[3])).slice(0,3), cross(a,b));
    return [x,y,z,a[3]*b[3]-dot(a.slice(0,3),b.slice(0,3))];
  };
  const rotate = (q,p) => {
    const t = scale(cross(q,p),2);
    return add(p,add(scale(t,q[3]),cross(q,t)));
  };
  const rotation = (axis,angle) => [...scale(axis,Math.sin(angle/2)),Math.cos(angle/2)];

  function orderFace(vertices, ids, normal) {
    const center = mean(ids.map(i => vertices[i]));
    const x = unit(sub(vertices[ids[0]],center));
    const y = cross(normal,x);
    const angle = i => {
      const p = sub(vertices[i],center);
      return Math.atan2(dot(p,y),dot(p,x));
    };
    return [...ids].sort((a,b) => angle(a)-angle(b));
  }

  function hull(vertices) {
    const faces = new Map();
    for (let i=0;i<vertices.length;i++) {
      for (let j=i+1;j<vertices.length;j++) {
        for (let k=j+1;k<vertices.length;k++) {
          let n = cross(sub(vertices[j],vertices[i]),sub(vertices[k],vertices[i]));
          if (Math.hypot(...n)<1e-9) continue;
          n = unit(n);
          const heights = vertices.map(p => dot(n,sub(p,vertices[i])));
          if (heights.some(h => h>1e-9) && heights.some(h => h< -1e-9)) continue;
          if (heights.some(h => h>1e-9)) n = scale(n,-1);
          const ids = heights.flatMap((h,index) => Math.abs(h)<1e-9 ? [index] : []);
          const key = ids.join(',');
          if (!faces.has(key)) faces.set(key,orderFace(vertices,ids,n));
        }
      }
    }
    return [...faces.values()];
  }

  function mesh(vertices, faces=hull(vertices)) {
    const radius = Math.max(...vertices.map(p => Math.hypot(...p)));
    vertices = vertices.map(p => scale(p,1/radius));
    const normals = faces.map(([a,b,c]) => unit(cross(sub(vertices[b],vertices[a]),sub(vertices[c],vertices[a]))));
    const edges = new Map();
    faces.forEach((face,f) => face.forEach((a,i) => {
      const b = face[(i+1)%face.length], key = edgeKey(a,b);
      if (!edges.has(key)) edges.set(key,{a,b,faces:[]});
      edges.get(key).faces.push(f);
    }));
    const primal = vertices.map(() => []);
    const dual = faces.map(() => []);
    function connect(graph,a,b,edge) {
      graph[a].push({to:b,edge});
      graph[b].push({to:a,edge});
    }
    edges.forEach(edge => {
      connect(primal,edge.a,edge.b,edge);
      connect(dual,...edge.faces,edge);
    });
    [...primal,...dual].forEach(neighbors => neighbors.sort((a,b) => a.to-b.to));
    return {vertices,faces,normals,edges:[...edges.values()],primal,dual};
  }

  const signs = [-1,1];
  const ico = signs.flatMap(a => signs.flatMap(b => {
    const phi = (1+Math.sqrt(5))/2;
    return [[0,a,b*phi],[b*phi,0,a],[a,b*phi,0]];
  }));
  const icosahedron = mesh(ico);

  function truncate(solid) {
    const vertices = [], corners = new Map();
    solid.primal.forEach((neighbors,a) => neighbors.forEach(({to:b}) => {
      corners.set(a+','+b,vertices.length);
      vertices.push(scale(add(scale(solid.vertices[a],2),solid.vertices[b]),1/3));
    }));
    const corner = (a,b) => corners.get(a+','+b);
    const faces = solid.faces.map(face => face.flatMap((a,i) => {
      const b = face[(i+1)%face.length];
      return [corner(a,b),corner(b,a)];
    }));
    solid.primal.forEach((neighbors,a) => {
      faces.push(orderFace(vertices,neighbors.map(({to:b}) => corner(a,b)),solid.vertices[a]));
    });
    return mesh(vertices,faces);
  }

  const catalog = {
    'Tetrahedron': mesh([[1,1,1],[1,-1,-1],[-1,1,-1],[-1,-1,1]]),
    'Cube': mesh(signs.flatMap(x => signs.flatMap(y => signs.map(z => [x,y,z])))),
    'Octahedron': mesh(signs.flatMap(s => [[s,0,0],[0,s,0],[0,0,s]])),
    'Dodecahedron': mesh(icosahedron.faces.map(face => mean(face.map(i => ico[i])))),
    'Icosahedron': icosahedron,
    'Truncated icosahedron': truncate(icosahedron)
  };

  function traverse(graph, root, depthFirst=false) {
    const seen = new Set([root]), links = [];
    function discover(from, callback) {
      for (const {to,edge} of graph[from]) {
        if (seen.has(to)) continue;
        seen.add(to);
        links.push({from,to,edge});
        callback(to);
      }
    }
    if (depthFirst) {
      const visit = from => discover(from,visit);
      visit(root);
    } else {
      const queue = [root];
      for (let i=0;i<queue.length;i++) discover(queue[i],to => queue.push(to));
    }
    return links;
  }

  function steepest(solid, requested) {
    let direction = unit(requested);
    const clearance = d => Math.min(...solid.edges.map(({a,b}) =>
      Math.abs(dot(d,sub(solid.vertices[a],solid.vertices[b])))));
    if (clearance(direction)<=1e-10) {
      // Each edge excludes at most two exact ties along this quadratic curve.
      const original = direction;
      const samples = 2*solid.edges.length+1;
      let best = 0;
      for (let i=0;i<samples;i++) {
        const t = -1+2*i/(samples-1);
        const candidate = unit(add(original,scale([1,t,t*t],1e-5)));
        const margin = clearance(candidate);
        if (margin>best) { best=margin; direction=candidate; }
      }
    }
    const edges = new Set();
    solid.primal.forEach((neighbors,a) => {
      let best = 0, selected;
      for (const {to,edge} of neighbors) {
        const slope = dot(direction,unit(sub(solid.vertices[to],solid.vertices[a])));
        if (slope>best) { best=slope; selected=edge; }
      }
      if (selected) edges.add(selected);
    });
    return {edges,direction};
  }

  function unfolding(solid, method, graph, start, requested) {
    const faceRoot = method!=='steepest' && graph==='keep' ? start : 0;
    let cut, direction;
    if (method==='steepest') {
      ({edges:cut,direction} = steepest(solid,requested));
    } else {
      const selected = new Set(traverse(graph==='cut' ? solid.primal : solid.dual,start,method==='dfs').map(link => link.edge));
      cut = graph==='cut' ? selected : new Set(solid.edges.filter(edge => !selected.has(edge)));
    }
    const hinges = traverse(solid.dual.map(row => row.filter(({edge}) => !cut.has(edge))),faceRoot)
      .map(({from,to,edge}) => {
        const pivot = solid.vertices[edge.a];
        const axis = unit(sub(solid.vertices[edge.b],pivot));
        const n = solid.normals[to], target = solid.normals[from];
        const angle = Math.atan2(dot(axis,cross(n,target)),dot(n,target));
        return {from,to,edge,pivot,axis,angle};
      });
    function pose(progress) {
      const transforms = [];
      transforms[faceRoot] = {q:identity,t:[0,0,0]};
      for (const {from,to,pivot,axis,angle} of hinges) {
        const parent = transforms[from];
        const q = multiply(parent.q,rotation(axis,progress*angle));
        const t = sub(add(rotate(parent.q,pivot),parent.t),rotate(q,pivot));
        transforms[to] = {q,t};
      }
      return solid.faces.map((face,i) => face.map(v => add(rotate(transforms[i].q,solid.vertices[v]),transforms[i].t)));
    }
    const [a,b] = solid.faces[faceRoot].map(i => solid.vertices[i]);
    const x = unit(sub(b,a)), y = cross(solid.normals[faceRoot],x);
    const panels = pose(1).map(face => face.map(p => [dot(sub(p,a),x),dot(sub(p,a),y)]));
    return {cut,hinges,direction,faceRoot,pose,panels};
  }

  const side = (a,b,p) => (b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
  function intersectionArea(a,b) {
    let clipped = a;
    b.forEach((start,i) => {
      if (!clipped.length) return;
      const end = b[(i+1)%b.length], next = [];
      clipped.forEach((p,j) => {
        const q = clipped[(j+1)%clipped.length];
        const dp = side(start,end,p), dq = side(start,end,q);
        if (dp>=0) next.push(p);
        if ((dp<0)!==(dq<0)) next.push(add(p,scale(sub(q,p),dp/(dp-dq))));
      });
      clipped = next;
    });
    return Math.abs(clipped.slice(1,-1).reduce((area,p,i) =>
      area+side(clipped[0],p,clipped[i+2]),0))/2;
  }

  function overlaps(panels) {
    const faces = new Set();
    let pairs = 0;
    panels.forEach((a,i) => {
      const edge = sub(a[0],a[1]);
      const tolerance = 1e-9*dot(edge,edge);
      for (let j=i+1;j<panels.length;j++) {
        if (intersectionArea(a,panels[j])<=tolerance) continue;
        faces.add(i);
        faces.add(j);
        pairs++;
      }
    });
    return {faces,pairs};
  }

  return {catalog,unfolding,overlaps,intersectionArea,add,sub,scale,dot,cross,unit,mean,identity,multiply,rotate,rotation};
})();
