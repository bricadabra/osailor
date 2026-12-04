/**
 * Land mask of a race (osailor-cdn races/<id>/land.bin.gz): one bit per cell
 * of 1/res degree, rows north to south, most significant bit first. Outside
 * the race's box counts as land: the box is the playing field.
 */

export function createLand({ lon0, lat0, res, nx, ny }, bits) {
  return (lon, lat) => {
    const i = Math.floor((lon - lon0) * res);
    const j = Math.floor((lat0 - lat) * res);
    if (i < 0 || j < 0 || i >= nx || j >= ny) return true;
    const k = j * nx + i;
    return (bits[k >> 3] & (0x80 >> (k & 7))) !== 0;
  };
}
