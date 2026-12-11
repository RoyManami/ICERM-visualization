# Polyhedral Unfolding Explorer

## Goals and requirements

- Build a static, self-contained webpage using vanilla JavaScript, HTML, CSS, and WebGL. Keep all project files in this directory. Target GitHub Pages with no server or build step.
- Offer the tetrahedron, cube, octahedron, dodecahedron, icosahedron, and truncated icosahedron.
- Offer breadth-first search (BFS) and depth-first search (DFS) on either the vertex graph (cut tree) or face graph (keep tree). Let users choose the starting vertex or face. Offer steepest edge on the vertex graph with a selectable ascent direction.
- Display every edge of the current cut tree together on the folded solid, including when the tree is derived from a keep-tree traversal. Render the edges as an overlay so face occlusion never hides them.
- Provide a 3D trackball camera, play/pause, and a scrubber from the folded solid to the flat layout.
- Provide a separate view of the final 2D layout, optional overlap highlighting, and PNG and SVG export.
- Provide a day/dark switch and consistent, one-based face numbers in both 3D views, the flat layout, and the exported images.

## Geometry and algorithms

- Each catalog solid is a closed convex polyhedron with planar, convex polygonal faces and consistently outward-oriented face boundaries. Keep the original polygon edges for graph construction. Triangulate polygon interiors only for WebGL rendering.
- The primal graph has a node per vertex and an edge per polyhedron edge. The dual graph has a node per face and an edge across each shared polyhedron edge. The primal cut tree contains `V - 1` edges. The complementary edges correspond to the dual keep tree and its `F - 1` hinges, by planar spanning-tree duality on the sphere.
- BFS discovers neighbors with a FIFO queue. DFS follows each newly discovered neighbor before backtracking. Use stable neighbor ordering so the same solid, method, and root reproduce the same tree.
- For steepest edge, use a generic direction `d` with a unique highest vertex. For every other vertex `v`, choose the incident ascending edge to `w` that maximizes `dot(d, w - v) / length(w - v)`. Strict height increase excludes cycles, and convexity ensures each nonmaximum vertex has an ascending edge. Azimuth and elevation specify the requested direction. If an edge's endpoint heights are tied within `1e-10`, choose a nearby direction from a deterministic set of small quadratic-curve perturbations, maximizing the minimum absolute edge height difference. Resolve equal slopes by stable neighbor order.
- Root the keep tree at a face. Inherit each parent's rigid transform and rotate the child subtree around the shared hinge by the signed dihedral correction scaled by animation progress. Project the endpoint into the root face's plane for the 2D view so both views use the same final geometry.
- Test overlap by intersecting pairs of convex panel polygons and checking intersection area against a scale-aware tolerance. Shared edges and vertex contact do not count.

References: Wolfram Schlickenrieder, *Nets of Polyhedra* (1997), [thesis link via MIT lecture notes](https://courses.csail.mit.edu/6.885/fall04/erik_notes/100dpi/L10-4.html). Brendan Lucier, [*Unfolding and Reconstructing Polyhedra*](https://uwspace.uwaterloo.ca/items/69b70b9e-d3ba-4e86-98fc-042f61dea62f), documents the steepest-edge rule and its overlap counterexamples.

## Architecture and code organization

- `geometry.js` builds the Platonic solids from their convex hulls and constructs the truncated icosahedron by cutting each icosahedron edge at its thirds. It supplies primal and dual adjacency, tree generation, quaternion hinge transforms, and convex polygon clipping.
- `viewer.js` draws the interactive WebGL canvases using an orthographic camera, virtual trackball, and depth-tested panels. The separate cut-tree overview stays in folded coordinates because cuts separate during animation. A depth-independent stroke pass displays all its cut edges.
- `index.html`, `style.css`, and `app.js` provide the responsive interface, playback, and exports. PNG rasterizes the same SVG used for the preview and SVG download. Overlapping faces are tinted when enabled. Dashed segments are hinges, solid segments are cuts. Classic deferred scripts allow opening the page directly from disk.
- The theme starts from the system preference and stores an explicit selection locally when browser storage is available. Face numbers are stable catalog face indices plus one. The SVG places them at panel centers, and the 3D view displays a label only when its projected center is visible, using the same depth ordering as the panel render.
- `tests/geometry.test.js` is a dependency-free numerical test suite for the catalog and unfolding functions.

## Development status

- Implemented the catalog, graph and hinge algorithms, overlap checks, WebGL views and trackball, playback, SVG preview, and SVG/PNG export.
- Passed the numerical suite for 420 unfoldings, with 3 overlapping cases and 417 overlap-free cases. The suite covers all BFS/DFS roots and six directions per solid for steepest edge, including axis-aligned inputs.
- Smoke-tested selection, cut-overlay draw counts, playback, scrubbing, and export handler wiring with simulated DOM and WebGL. Headless Chrome exited at startup in this environment. Real WebGL rendering, pointer interaction, and downloaded image contents still need a browser check.
- Smoke-tested the theme switch and persistence, matching face counts, hiding occluded labels, and removal of stale labels after switching solids with simulated DOM and WebGL.
- GitHub clone and push are pending. GitHub DNS resolution failed in this environment, and local creation of `.git` was denied by workspace permissions.

## Correctness and testing

- Validate mesh edge incidence, opposite boundary directions at each shared edge, and `V - E + F = 2` for every catalog solid.
- For each method, verify that both trees are spanning, connected, acyclic, and complementary. Exercise all BFS/DFS roots and representative steepest-edge directions including degeneracies.
- At sampled animation positions, verify face rigidity and coincidence of both endpoints of every hinge. Verify the folded pose at progress zero and coplanarity with consistent face normals at progress one.
- Check overlapping, contained, disjoint, edge-touching, and vertex-touching polygon pairs. Verify that exported layouts match the preview.
- In a browser, verify model and method selection, visibility of occluded cut edges in the tree overview, trackball input, playback, scrubbing, responsive layout, and both image downloads.

## Limitations and open questions

- Catalog meshes are convex. Custom meshes and nonconvex polyhedra are outside the initial scope.
- A flat layout can overlap. Intermediate animation poses can also self-intersect. The overlap feature covers the final planar arrangement.
- The tree overview draws occluded edges over the folded object. Some edges can project onto one another from a given viewing angle. Rotating the overview changes the projection.

## Running, testing, and deploying

Open `index.html` directly in a WebGL-capable browser. To serve it over HTTP, run `python3 -m http.server 8000` from the project root and visit `http://localhost:8000/`.

Run the geometry tests with macOS JavaScriptCore:

```sh
/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc geometry.js tests/geometry.test.js
```

Or use Node.js:

```sh
node -e "const fs=require('node:fs'); global.print=console.log; require('node:vm').runInThisContext(['geometry.js','tests/geometry.test.js'].map(p=>fs.readFileSync(p,'utf8')).join('\n'))"
```

Deploy to [RoyManami/ICERM-visualization](https://github.com/RoyManami/ICERM-visualization). Clone the remote into an empty directory within the project folder, copy in the project files while preserving existing remote content, then commit and push to the publishing branch. Keep local editor history and browser profiles out of the commit. In the repository's Pages settings, publish the root of that branch. The expected project site is `https://roymanami.github.io/ICERM-visualization/`. The app uses relative asset URLs and requires no build step. Neither the repository state nor the live URL has been verified.
