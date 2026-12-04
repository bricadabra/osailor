/**
 * The fleet shown in the workshop: every boat osailor has or will have, its
 * main dimensions (for the drawings, src/blueprint.js). A boat sails when its polar is on the CDN (boats/<id>.json, listed by
 * the catalog): its sails and gear come from there. Everything listed here
 * and not on the CDN is shown as coming.
 *
 * Generic boats, not class or team names: a 60-foot monohull, not a brand.
 * Dimensions in metres; `kind` mono | tri; `draft` is the keel or the board;
 * `number` is painted on the mainsail.
 */

const n = (fr, en) => ({ fr, en });

export const FLEET = [
  {
    id: "monohull60",
    number: "60",
    kind: "mono",
    name: n("Monocoque 60 pieds", "60-foot monohull"),
    loa: 18.28,
    beam: 5.85,
    draft: 4.5,
    mast: 29,
    foils: false,
  },
  {
    id: "monohull40",
    number: "40",
    kind: "mono",
    name: n("Monocoque 40 pieds", "40-foot monohull"),
    loa: 12.19,
    beam: 4.5,
    draft: 3,
    mast: 19,
    foils: false,
  },
  {
    id: "tri50",
    number: "50",
    kind: "tri",
    name: n("Trimaran 50 pieds", "50-foot trimaran"),
    loa: 15.24,
    beam: 15.24,
    draft: 2.2,
    mast: 23,
    foils: false,
  },
  {
    id: "tri32m",
    number: "32",
    kind: "tri",
    name: n("Trimaran géant 32 m", "32 m giant trimaran"),
    loa: 32,
    beam: 23,
    draft: 4.5,
    mast: 37,
    foils: true,
  },
];
