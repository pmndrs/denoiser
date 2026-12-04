pt-classroom-still-jitter-ph: 640x360, frames 16..63, still camera, diffuse. Pixels: edge 28.6 %, flip 23.5 %, rest 71.4 % (flip overlaps edge)

| arm | flicker rest | flicker edge | edge / rest | flicker flip | flip / rest | error rest | error edge | edge / rest | bias rest | bias edge | same-phase rest | same-phase edge |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| ours | 0.019 | 0.396 | 21.31 | 0.538 | 28.98 | 0.326 | 0.369 | 1.13 | 0.268 | 0.257 | 0.048 | 0.200 |
| jh | 0.019 | 0.273 | 14.65 | 0.368 | 19.77 | 0.329 | 0.440 | 1.34 | 0.270 | 0.285 | 0.046 | 0.203 |
| cguides | 0.012 | 0.041 | 3.45 | 0.047 | 3.97 | 0.329 | 0.480 | 1.46 | 0.271 | 0.295 | 0.046 | 0.144 |
| cguides-jh | 0.012 | 0.041 | 3.45 | 0.047 | 3.98 | 0.329 | 0.480 | 1.46 | 0.271 | 0.295 | 0.046 | 0.144 |
| cguides-recurrent | 0.010 | 0.022 | 2.27 | 0.025 | 2.54 | 0.326 | 0.547 | 1.68 | 0.265 | 0.396 | 0.061 | 0.104 |
| RELAX | 0.029 | 0.280 | 9.78 | 0.363 | 12.68 | 0.367 | 0.386 | 1.05 | 0.312 | 0.275 | 0.034 | 0.123 |
