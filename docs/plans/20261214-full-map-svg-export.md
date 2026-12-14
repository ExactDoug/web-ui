# Full graph-map SVG export (proof of concept)

The graph canvas already paints nodes, labels, tables and decorations in SVG; Cytoscape
owns the edge geometry and canvas-rendered links. Export combines the SVG layers in
model coordinates with vector links and embeds library images from the existing cache.

The map toolbar mounts a temporary read-only graph canvas for the saved map, with no
hidden layers, no search dimming and no parallel-link merge. The viewport of the
interactive map is never modified. The canvas method returns a standalone SVG string
so another host can reuse it without implementing a second renderer.

Scope: graph maps and supported elements in the existing renderer. Geographic canvases,
tile backgrounds and self-loop edge geometry are not supported in this prototype.
DCI rule-based images retain the renderer's existing limitation to default images.
Custom icons use the existing registry and its fallback behavior; fonts are referenced by
family, not embedded. Arrowheads are vector approximations. Missing required decoration
images, unresolved objects or links, unsupported elements, and invalid edge geometry stop
the export rather than silently omitting them.
There is no server mutation or persistent rendering service.

Verification before merging:
- Run lint, build, unit tests and mocked browser export test.
- Compare with large graph maps; verify all nodes, connections, labels, decorations,
  custom images, masks, parallel links, bounds and theme in an offline SVG viewer.
- Verify current-values and object access for read-only delegated users.
- Measure peak browser memory and duration for a 1,500-node or larger graph.
- Check unsupported map types and missing assets fail clearly; no customer data in fixtures.

A separate operational application can mount this component with resolved map data and
invoke exportSvg; the production integration and optional PNG conversion are out of scope.
