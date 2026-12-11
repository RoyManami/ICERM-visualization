'use strict';
const {add,sub,scale,dot,cross,unit,mean,rotate,rotation,multiply} = Geometry;
const palette = [[.31,.72,.69],[.36,.59,.86],[.57,.51,.83],[.77,.55,.76],[.32,.68,.81],[.49,.77,.66]];
const faceColor = i => palette[i%palette.length];
const initialCamera = multiply(rotation([1,0,0],.40),rotation([0,1,0],-.56));

// Return the depth where a ray through a screen point meets this face.
function depthAt(point,polygon) {
  const [a,b,c] = polygon;
  const normal = cross(sub(b,a),sub(c,a));
  if (Math.abs(normal[2])<1e-10) return Infinity;
  for (let i=0;i<polygon.length;i++) {
    const p = polygon[i], q = polygon[(i+1)%polygon.length];
    const side = cross(sub(q,p),sub(point,p))[2];
    if (side*Math.sign(normal[2])< -1e-10) return Infinity;
  }
  return a[2]-(normal[0]*(point[0]-a[0])+normal[1]*(point[1]-a[1]))/normal[2];
}

function createViewer(canvas, draw) {
  const gl = canvas.getContext('webgl',{alpha:true,antialias:true});
  if (!gl) throw new Error('WebGL is unavailable. The 2D layout and image exports are still available.');

  function shader(type,source) {
    const compiled = gl.createShader(type);
    gl.shaderSource(compiled,source);
    gl.compileShader(compiled);
    if (!gl.getShaderParameter(compiled,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(compiled));
    return compiled;
  }
  const program = gl.createProgram();
  gl.attachShader(program,shader(gl.VERTEX_SHADER,
    'attribute vec3 position; attribute vec3 color; varying vec3 tint; void main(){ gl_Position=vec4(position,1.); tint=color; }'));
  gl.attachShader(program,shader(gl.FRAGMENT_SHADER,
    'precision mediump float; varying vec3 tint; void main(){ gl_FragColor=vec4(tint,1.); }'));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  ['position','color'].forEach((name,i) => {
    const location = gl.getAttribLocation(program,name);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location,3,gl.FLOAT,false,24,12*i);
  });
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);

  const faceLabels = document.createElement('div');
  faceLabels.className = 'face-labels';
  faceLabels.setAttribute('aria-hidden','true');
  canvas.after(faceLabels);
  const labels = [];
  let q = initialCamera, zoom = 1, pointer = null;
  function trackPoint(event) {
    const box = canvas.getBoundingClientRect();
    const r = Math.min(box.width,box.height)/2;
    const x = (event.clientX-box.left-box.width/2)/r;
    const y = (box.top+box.height/2-event.clientY)/r;
    const d = x*x+y*y;
    return unit([x,y,d<=.5 ? Math.sqrt(1-d) : .5/Math.sqrt(d)]);
  }
  canvas.addEventListener('pointerdown',event => {
    if (pointer || event.button!==0) return;
    canvas.setPointerCapture(event.pointerId);
    pointer = {id:event.pointerId,point:trackPoint(event)};
  });
  canvas.addEventListener('pointermove',event => {
    if (pointer?.id!==event.pointerId) return;
    const next = trackPoint(event), axis = cross(pointer.point,next);
    const sine = Math.hypot(...axis);
    if (sine>1e-8) q = unit(multiply(rotation(scale(axis,1/sine),Math.atan2(sine,dot(pointer.point,next))),q));
    pointer.point = next;
    draw();
  });
  canvas.addEventListener('lostpointercapture',() => { pointer=null; });
  canvas.addEventListener('wheel',event => {
    event.preventDefault();
    zoom = Math.max(.35,Math.min(4,zoom*Math.exp(-event.deltaY*.001)));
    draw();
  },{passive:false});
  canvas.addEventListener('keydown',event => {
    const steps = {ArrowUp:[[1,0,0],-.12],ArrowDown:[[1,0,0],.12],ArrowLeft:[[0,1,0],-.12],ArrowRight:[[0,1,0],.12]};
    if (!steps[event.key]) return;
    event.preventDefault();
    q = unit(multiply(rotation(...steps[event.key]),q));
    draw();
  });
  new ResizeObserver(draw).observe(canvas);

  function render(polygons, cutEdges=[], foldedOverview=false) {
    const dpr = Math.min(devicePixelRatio,2);
    const width = Math.round(canvas.clientWidth*dpr), height = Math.round(canvas.clientHeight*dpr);
    if (!width || !height) return;
    if (canvas.width!==width) canvas.width=width;
    if (canvas.height!==height) canvas.height=height;
    gl.viewport(0,0,width,height);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    const points = polygons.flat(), center = mean(points);
    const radius = Math.max(...points.map(p => Math.hypot(...sub(p,center))));
    const fit = .83*Math.min(width,height)*zoom/radius;
    const camera = p => rotate(q,sub(p,center));
    const clip = ([x,y,z]) => [x*fit/width,y*fit/height,-z/(radius*1.2)];
    const orientedFaces = polygons.map(face => face.map(camera));
    const projected = orientedFaces.map(face => face.map(clip));
    const triangles = [], lines = [], overlay = [];
    function vertex(batch,p,color) { batch.push(...p,...color); }
    function line(batch,a,b,color,thickness) {
      const dx = (b[0]-a[0])*width, dy = (b[1]-a[1])*height;
      const length = Math.hypot(dx,dy);
      if (length<1e-6) return;
      const offset = [-dy/length*thickness*dpr/width,dx/length*thickness*dpr/height,-.0001];
      const p = add(a,offset), r = add(b,offset);
      const s = sub(a,offset), t = sub(b,offset);
      s[2]=a[2]-.0001;
      t[2]=b[2]-.0001;
      [p,s,r,r,s,t].forEach(point => vertex(batch,point,color));
    }
    projected.forEach((p,i) => {
      const oriented = orientedFaces[i];
      const normal = unit(cross(sub(oriented[1],oriented[0]),sub(oriented[2],oriented[0])));
      const light = .6+.4*Math.abs(dot(normal,unit([-.3,.5,1])));
      const color = scale(foldedOverview ? [.26,.36,.47] : faceColor(i),light);
      for (let j=1;j<p.length-1;j++) [p[0],p[j],p[j+1]].forEach(point => vertex(triangles,point,color));
      p.forEach((point,j) => line(lines,point,p[(j+1)%p.length],[.055,.09,.15],1.6));
    });
    cutEdges.forEach(([a,b]) => line(overlay,clip(camera(a)),clip(camera(b)),[1,.54,.42],3));
    function batch(data) {
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLES,0,data.length/6);
    }
    batch(triangles);
    batch(lines);
    gl.disable(gl.DEPTH_TEST);
    batch(overlay);
    gl.enable(gl.DEPTH_TEST);

    while (labels.length<projected.length) {
      const label = document.createElement('span');
      label.textContent = labels.length+1;
      faceLabels.append(label);
      labels.push(label);
    }
    labels.forEach((label,i) => {
      const face = projected[i];
      if (!face) { label.hidden=true; return; }
      const point = mean(face);
      // Coplanar overlaps use the same draw order as WebGL's LEQUAL pass.
      label.hidden = !Number.isFinite(depthAt(point,face)) || projected.some((other,j) => {
        if (i===j) return false;
        const depth = depthAt(point,other);
        return depth<point[2]-1e-7 || (j>i && Math.abs(depth-point[2])<=1e-7);
      });
      label.style.left = (point[0]+1)*50+'%';
      label.style.top = (1-point[1])*50+'%';
    });
  }
  return {render,reset() { q=initialCamera; zoom=1; draw(); }};
}
