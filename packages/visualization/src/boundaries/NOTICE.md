# Map boundaries

| Map                                      | Source                                                                                                                    | License               |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Peru's departments (`peru.json`)         | [Natural Earth](https://www.naturalearthdata.com/) 5.1.2, 1:10m                                                           | Public domain         |
| World (bundled by `flint-chart`)         | [World Bank Official Boundaries](https://datacatalog.worldbank.org/search/dataset/0038272/world-bank-official-boundaries) | CC BY 4.0             |
| United States (bundled by `flint-chart`) | US Census Bureau, through [us-atlas](https://github.com/topojson/us-atlas)                                                | Public domain and ISC |

`peru.json` is written by `make peru-boundaries`. Its changes to Natural Earth: only Peru, points rounded to three decimals, and the province of Lima joined to its department.

The user can download more maps from [geoBoundaries](https://www.geoboundaries.org/). Each one has its own source and license, which are stored with it. `packages/maps` only offers those that ask for nothing but credit.

The credit at the foot of a map is part of the chart. The World Bank's license requires it: never remove it.
