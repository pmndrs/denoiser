pt-classroom-still-jitter: 640x360, frames 16..63, still camera, diffuse. Pixels: edge 28.6 %, flip 23.5 %, rest 71.4 % (flip overlaps edge)

| arm | flicker rest | flicker edge | edge / rest | flicker flip | flip / rest | error rest | error edge | edge / rest | bias rest | bias edge | same-phase rest | same-phase edge |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| ours | 0.019 | 0.396 | 21.33 | 0.542 | 29.20 | 0.262 | 0.433 | 1.66 | 0.257 | 0.254 | 0.048 | 0.200 |
| jh | 0.019 | 0.273 | 14.67 | 0.370 | 19.91 | 0.264 | 0.388 | 1.47 | 0.260 | 0.281 | 0.046 | 0.203 |
| cguides | 0.012 | 0.041 | 3.46 | 0.048 | 4.00 | 0.264 | 0.315 | 1.19 | 0.260 | 0.286 | 0.046 | 0.144 |
| cguides-jh | 0.012 | 0.041 | 3.46 | 0.048 | 4.00 | 0.264 | 0.315 | 1.19 | 0.260 | 0.286 | 0.046 | 0.144 |
| cguides-recurrent | 0.010 | 0.022 | 2.27 | 0.025 | 2.56 | 0.261 | 0.400 | 1.53 | 0.253 | 0.387 | 0.061 | 0.104 |
| RELAX | 0.029 | 0.280 | 9.79 | 0.366 | 12.77 | 0.306 | 0.367 | 1.20 | 0.304 | 0.271 | 0.034 | 0.123 |
