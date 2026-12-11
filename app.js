'use strict';
const byId = id => document.getElementById(id);
const solidInput = byId('solid'), method = byId('method'), graph = byId('graph');
const root = byId('root'), progress = byId('progress'), play = byId('play');
const azimuth = byId('azimuth'), elevation = byId('elevation'), highlight = byId('overlap');
const net = byId('net'), message = byId('message');
const catalog = Geometry.catalog;
const svgNS = 'http://www.w3.org/2000/svg';
let solid, result, folded, cuts, overlaps, animation, tree;
let playing = false, frame = 0, previousTime = null;

const themeButton = byId('theme');
const systemTheme = matchMedia('(prefers-color-scheme: dark)');
let themePreference;
try {
  const savedTheme = localStorage.getItem('unfolding-theme');
  if (savedTheme==='light' || savedTheme==='dark') themePreference = savedTheme;
} catch {
  // The switch remains usable when browser storage is disabled.
}
function applyTheme() {
  const theme = themePreference ?? (systemTheme.matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = theme;
  themeButton.setAttribute('aria-pressed',String(theme==='dark'));
}
themeButton.addEventListener('click',() => {
  themePreference = document.documentElement.dataset.theme==='dark' ? 'light' : 'dark';
  try { localStorage.setItem('unfolding-theme',themePreference); } catch {}
  applyTheme();
});
systemTheme.addEventListener('change',applyTheme);
applyTheme();

function options(select,values) {
  select.replaceChildren(...values.map(([value,label]) => new Option(label,value)));
}
options(solidInput,Object.keys(catalog).map(name => [name,name]));
solidInput.value = 'Cube';

function svgElement(tag,attributes) {
  const element = document.createElementNS(svgNS,tag);
  Object.entries(attributes).forEach(([name,value]) => element.setAttribute(name,value));
  return element;
}

function drawNet() {
  const panels = result.panels.map(panel => panel.map(([x,y]) => [x,-y]));
  const points = panels.flat();
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  const width = Math.max(...xs)-x, height = Math.max(...ys)-y;
  const padding = .065*Math.max(width,height);
  const bounds = [x-padding,y-padding,width+2*padding,height+2*padding];
  const svg = svgElement('svg',{viewBox:bounds.join(' '),role:'img','aria-label':'Fully unfolded panels'});
  const lineWeight = Math.min(.0035*Math.max(width,height),.016);
  panels.forEach((panel,i) => {
    const color = faceColor(i).map(channel => Math.round(channel*255));
    svg.append(svgElement('polygon',{
      points:panel.map(p => p.join(',')).join(' '),
      fill:highlight.checked && overlaps.faces.has(i) ? '#ff8c79' : 'rgb('+color.join(',')+')',
      'fill-opacity':.84
    }));
  });
  const hinges = new Set(result.hinges.map(({edge}) => edge));
  const solidEdges = new Map(solid.edges.flatMap(edge => [
    [edge.a+','+edge.b,edge],[edge.b+','+edge.a,edge]
  ]));
  solid.faces.forEach((face,i) => face.forEach((vertex,j) => {
    const k = (j+1)%face.length, edge = solidEdges.get(vertex+','+face[k]);
    const hinge = hinges.has(edge);
    if (hinge && edge.faces[0]!==i) return;
    const [x1,y1] = panels[i][j], [x2,y2] = panels[i][k];
    svg.append(svgElement('line',{
      x1,y1,x2,y2,stroke:'#162435','stroke-width':lineWeight,
      'stroke-dasharray':hinge ? [3*lineWeight,2*lineWeight].join(' ') : 'none',
      'stroke-linecap':'round'
    }));
  }));
  panels.forEach((panel,i) => {
    const [x,y] = mean(panel);
    const edge = sub(panel[1],panel[0]);
    const fontSize = .31*Math.hypot(...edge);
    const label = svgElement('text',{
      x,y,'text-anchor':'middle','dominant-baseline':'central',
      'font-family':'system-ui, sans-serif','font-size':fontSize,'font-weight':'700',
      fill:'#101b29',stroke:'#fff','stroke-width':fontSize*.14,'stroke-linejoin':'round',
      'paint-order':'stroke'
    });
    label.textContent = i+1;
    svg.append(label);
  });
  net.replaceChildren(svg);
  const {faces,pairs} = overlaps;
  byId('overlap-status').textContent = pairs
    ? faces.size+' overlapping panels · '+pairs+(pairs===1 ? ' pair' : ' pairs')
    : 'No panel overlaps';
}

function drawAnimation() {
  if (result) animation?.render(result.pose(Number(progress.value)/1000));
}
function drawTree() {
  if (result) tree?.render(folded,cuts,true);
}

try {
  animation = createViewer(byId('animation'),drawAnimation);
  tree = createViewer(byId('tree'),drawTree);
} catch (error) {
  message.textContent = error.message;
  byId('play').disabled = byId('reset').disabled = progress.disabled = !animation;
}

function stop() {
  playing = false;
  previousTime = null;
  cancelAnimationFrame(frame);
  play.textContent = 'Play';
}

function setProgress(value) {
  progress.value = value;
  byId('percent').value = Math.round(Number(progress.value)/10)+'%';
  drawAnimation();
}

function refresh(rebuildRoots) {
  solid = catalog[solidInput.value];
  const steepest = method.value==='steepest';
  byId('graph-field').hidden = byId('root-field').hidden = steepest;
  byId('direction').hidden = !steepest;
  const onVertices = graph.value==='cut';
  byId('root-label').textContent = onVertices ? 'Starting vertex' : 'Starting face';
  if (rebuildRoots) {
    const nodes = onVertices ? solid.vertices : solid.faces;
    options(root,nodes.map((_,i) => [i,(onVertices ? 'Vertex ' : 'Face ')+(i+1)]));
  }
  const radians = Math.PI/180;
  const a = (Number.isFinite(azimuth.valueAsNumber) ? azimuth.valueAsNumber%360 : 35)*radians;
  const e = Math.max(-90,Math.min(90,Number.isFinite(elevation.valueAsNumber) ? elevation.valueAsNumber : 25))*radians;
  result = Geometry.unfolding(solid,method.value,graph.value,Number(root.value),
    [Math.cos(e)*Math.cos(a),Math.cos(e)*Math.sin(a),Math.sin(e)]);
  folded = solid.faces.map(face => face.map(v => solid.vertices[v]));
  cuts = [...result.cut].map(({a,b}) => [solid.vertices[a],solid.vertices[b]]);
  overlaps = Geometry.overlaps(result.panels);
  byId('tree-count').textContent = cuts.length+' cut edges · '+result.hinges.length+' hinges';
  stop();
  setProgress(0);
  drawTree();
  drawNet();
}
[solidInput,graph].forEach(input => input.addEventListener('change',() => refresh(true)));
[method,root,azimuth,elevation].forEach(input => input.addEventListener('change',() => refresh(false)));
highlight.addEventListener('change',drawNet);
byId('reset').addEventListener('click',() => animation?.reset());
progress.addEventListener('input',() => { stop(); setProgress(progress.value); });

let playbackPosition = 0;
function tick(time) {
  if (!playing) return;
  if (previousTime!==null) playbackPosition += (time-previousTime)/3;
  previousTime = time;
  setProgress(Math.min(1000,Math.round(playbackPosition)));
  if (playbackPosition>=1000) stop();
  else frame = requestAnimationFrame(tick);
}
play.addEventListener('click',() => {
  if (playing) { stop(); return; }
  playbackPosition = Number(progress.value);
  if (playbackPosition>=1000) playbackPosition=0;
  playing=true;
  play.textContent='Pause';
  frame=requestAnimationFrame(tick);
});

function download(blob,extension) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href=url;
  link.download=solidInput.value.toLowerCase().replaceAll(' ','-')+'-'+method.value+'.'+extension;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),30000);
}

function exportSvg() {
  const element = net.firstElementChild.cloneNode(true);
  const [,,w,h] = element.getAttribute('viewBox').split(' ').map(Number);
  const width = Math.max(1,Math.round(1800*w/Math.max(w,h)));
  const height = Math.max(1,Math.round(1800*h/Math.max(w,h)));
  element.setAttribute('width',width);
  element.setAttribute('height',height);
  const markup = new XMLSerializer().serializeToString(element);
  return {blob:new Blob([markup],{type:'image/svg+xml;charset=utf-8'}),width,height};
}

byId('svg').addEventListener('click',() => download(exportSvg().blob,'svg'));
byId('png').addEventListener('click',async () => {
  const {blob,width,height} = exportSvg();
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src=url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width=width;
    canvas.height=height;
    canvas.getContext('2d').drawImage(image,0,0);
    const png = await new Promise(resolve => canvas.toBlob(resolve,'image/png'));
    if (!png) throw new Error('PNG conversion failed');
    download(png,'png');
  } catch {
    message.textContent='Could not export PNG. You can still download the SVG.';
  } finally {
    URL.revokeObjectURL(url);
  }
});
refresh(true);
