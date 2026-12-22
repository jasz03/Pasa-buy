# Delivery areas: what is mapped and what to confirm

The server matches the customer's pin to a boundary in `server/areas.json`, or to a custom boundary drawn in **Admin → Zones**, which takes priority. The fee is that area's fixed day or night rate plus extra charges. Distance is never used.

The imported boundaries are simplified barangay outlines with 5 to 10 corners each. They are approximations, not surveyed price boundaries. No boundary was added or changed in this review.

## No boundary: customers here cannot order at that area's rate

| Area | Day | Night |
|---|---|---|
| Isdaon | ₱70 | ₱85 |
| Algon | ₱45 | ₱65 |
| Algon JJM | ₱60 | ₱70 |
| Onoman | ₱70 | ₱85 |
| Maitum | ₱135 | ₱150 |
| Sarmiento | ₱45 | ₱65 |
| Simulao | ₱160 | ₱180 |
| Babadan | ₱145 | ₱165 |
| Timberland | ₱60 | ₱80 |
| Lower / Upper Lucad | ₱60 | ₱80 |

**Risk:** if one of these places lies inside a mapped barangay, its pins get that barangay's rate instead. For example, a place inside the Trento Poblacion outline is charged as Trento. Drawing its boundary in Admin → Zones fixes this.

## Mapped, but the match needs confirmation

| Rate name | Boundary used | Confirm |
|---|---|---|
| Red Soil | Pulang-lupa, Trento | Same place? |
| Langkilaan | Langkila-an, Trento | Same place? |
| Crossing Cuevas, Centro Cuevas | Cuevas, Trento (one shape for both) | Where is the dividing line? The customer chooses for now. |
| Trento | Poblacion, Trento | Does the rate cover only the Poblacion? |
| Bunawan | Poblacion, Bunawan | Same question |
| Loreto | Poblacion, Loreto | Same question |
| Sta. Josefa | Poblacion, Santa Josefa | Same question |
| Veruela | Poblacion, Veruela | Same question |

## Mapped with a matching name, boundary not verified locally

Bunawan Brook, Libertad, Aurora, Patrocinio, Sta. Isabel, Kapatungan, Salvacion, Sta. Maria, Sampaguita.

Patrocinio and Langkilaan overlap by about 0.2 km² near 7.957, 126.061. Pins there are refused.

## Behaviour when the area is not certain

| Pin | Now |
|---|---|
| Outside every boundary | No fee; the request is blocked |
| Where two boundaries overlap or meet | No fee; the request is blocked |
| Cuevas | The customer must choose Crossing or Centro |
| Inside one boundary but close to its edge | Charged as that area |

About 8% of the mapped land is within 100 m of an edge, where a simplified outline is most likely to be wrong. The owner has not yet decided how to treat those pins or pins outside coverage.
