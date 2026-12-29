# Damascus 3D

An independent, GitHub Pages-ready 3D map experiment centered on Damascus, Syria.

## Publish with GitHub Pages

1. Create a public repository named `Damascus-3D`.
2. Upload **all files in this folder** to the repository root (not the containing folder).
3. Open **Settings → Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**.
5. Select branch `main` and folder `/ (root)`, then Save.
6. Wait for the Pages deployment. The site URL will be shown in the Pages settings.

No build step or API key is required for this starter.

## Current implementation

- MapLibre GL JS with OpenFreeMap's Liberty style.
- Damascus initial camera position, tilted 3D perspective, pan/zoom/rotation.
- 3D building extrusion where building footprints/heights exist in the vector tiles.
- Day / evening / night atmosphere presets.
- Clear / rain / snow / fog visual overlays.
- Place-label visibility, building visibility, search and reset-to-Damascus controls.
- Responsive controls for mobile and desktop.

## Important limitations

This is the first working foundation, not a pixel-perfect port of Rivas. Terrain elevation, moving traffic, birds, animated trees, clouds and moving water are not yet implemented. 3D building coverage and heights depend on OpenStreetMap data and the OpenFreeMap tiles available for Damascus; missing OSM building heights cannot be invented by the renderer. The terrain toggle currently explains that a DEM provider still needs to be configured.

For the full Rivas-like rendering pipeline, the next engineering phase should evaluate integrating or adapting the open-source [Streets GL](https://github.com/StrandedKitty/streets-gl) renderer and its tile infrastructure. That is a larger integration than a static GitHub Pages upload and may require a separate tile/data hosting plan.

## Data and attribution

- Map data: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL.
- Basemap style and vector tiles: [OpenFreeMap](https://openfreemap.org/).
- Map rendering: [MapLibre GL JS](https://maplibre.org/), BSD-3-Clause.

Respect each provider's current usage policies and attribution requirements. Public tile endpoints are not a guaranteed unlimited production service.
