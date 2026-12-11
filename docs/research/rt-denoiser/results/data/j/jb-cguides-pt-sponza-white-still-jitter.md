pt-sponza-white-still-jitter: 640x360, frames 16..63, still camera, diffuse. Pixels: edge 22.1 %, flip 14.7 %, rest 77.9 % (flip overlaps edge)

| arm | flicker rest | flicker edge | edge / rest | flicker flip | flip / rest | error rest | error edge | edge / rest | bias rest | bias edge | same-phase rest | same-phase edge |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| ours | 0.018 | 0.389 | 21.13 | 0.555 | 30.17 | 0.107 | 0.362 | 3.39 | 0.098 | 0.174 | 0.044 | 0.210 |
| jh | 0.017 | 0.238 | 14.13 | 0.334 | 19.81 | 0.112 | 0.309 | 2.75 | 0.105 | 0.215 | 0.042 | 0.177 |
| cguides | 0.010 | 0.034 | 3.48 | 0.040 | 3.99 | 0.113 | 0.245 | 2.17 | 0.106 | 0.220 | 0.042 | 0.126 |
| cguides-jh | 0.010 | 0.034 | 3.48 | 0.040 | 3.99 | 0.113 | 0.245 | 2.17 | 0.106 | 0.220 | 0.042 | 0.126 |
| cguides-recurrent | 0.010 | 0.016 | 1.64 | 0.017 | 1.78 | 0.129 | 0.286 | 2.22 | 0.120 | 0.279 | 0.055 | 0.079 |
| RELAX | 0.025 | 0.256 | 10.21 | 0.347 | 13.83 | 0.125 | 0.282 | 2.26 | 0.123 | 0.198 | 0.031 | 0.114 |
