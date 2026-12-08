# Snow Avalanche Simulation — Three.js Prototype

Executable web prototype with two layers:
- DSL: depth of snow transported down a synthetic slope
- PSL: particles emitted by the dense layer, with simplified visual turbulence.

## Prerequisites
- Python or any environment capable of running a local web server

## Start the project
- `python -m http.server` or any method to start the local server

It should tell on which port the server is running (usually 8000 or 5173) access it at http://localhost:8000 in your browser.

## Commands
- Start: launches the dense snow simulation and particle emission.
- Pause: stops the simulation.
- Reset: returns the snow to its starting point and clears the particles.
- Slider: adjusts the simulation parameters.
- Mouse: rotates, zooms, and moves the camera.

## Organization
- `src/physics/DenseSnowSimulation.js`: simplified DSL model.
- `src/physics/PowderCloudSimulation.js`: PSL particle system.
- `src/terrain/Terrain.js`: synthetic slope.
- `src/main.js`: Three.js scene, coupling, interface, and animation loop.

## Scientific Model and Limitations
This prototype is an interactive demonstration, not a validated solver:
- the DSL follows the local terrain gradient, transports mass and momentum via bilinear deposition, and uses a thickness-related term to limit accumulations at peaks
- friction and the dynamics of the DSL are over-simplified
- the PSL is a visual particle system, not a Navier–Stokes solution;
- the terrain and buildings are synthetic, not a geographical reconstruction of real data.

The next scientific step would be to gradually replace these approximations and compare the behaviors with those described in the article. Also, getting real world geographic data would be great.

The original research papers are available at https://filipecn.github.io/psa_anim/static/pdf/psa_anim.pdf and https://www.dora.lib4ri.ch/wsl/dload/wsl%3A16987/PDF/Bartelt-2013-Plume_formation_in_powder_snow_avalanches-(published_version).pdf

## AI
I used AI for knowing where to start, for the complex math formula, especially dealing with heights calculations. I then added more logic by myself, friction. It was useful to get some base values that i could then adjust by myself and improve the get better results.