# Permeability of a periodic cell

Interactive page of my project for the Homogenization course at Centrale Nantes.

**Open the page: https://irfan-yattoo.github.io/periodic-permeability/**

1. On the *Model* page, choose one circular grain or random grains, and change the porosity, the number of grains and the mesh.
2. Press *Run*. The Stokes problem is solved in the browser with P2-P1 finite elements and periodic boundaries.
3. The *Results* page shows the velocity, the pressure and the permeability tensor K.

| File | Content |
|---|---|
| `index.html` | the page |
| `page.js` | drawings and buttons |
| `solver.js` | cells, mesh, Stokes solver and simple models |
| `lib/` | Delaunator (triangulation), with its licence |

The page also works without internet: download the files and open `index.html`.

Mohammad Irfan Yattoo
