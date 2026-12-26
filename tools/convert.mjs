// Converts the GNM Body website data (gnm_body_data.js, from the GNM
// "website-assets" GitHub release) into a compact binary + JSON manifest.
//
//   node tools/convert.mjs /path/to/gnm_body_data.js assets/
//
// Output: gnm_body.json (small manifest) and gnm_body.bin (typed arrays).
// Only the fields the demos use are kept. Base64 is decoded to raw bytes and
// dense basis components drop their (redundant) index lists.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const [src, outDir] = process.argv.slice(2);
if (!src || !outDir) {
  console.error('usage: node tools/convert.mjs <gnm_body_data.js> <outDir>');
  process.exit(1);
}

const text = fs.readFileSync(src, 'utf8');
const raw = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
const b64 = (s) => Buffer.from(s, 'base64');

const chunks = [];
let offset = 0;
function add(name, buf, type) {
  const pad = (4 - (offset % 4)) % 4;
  if (pad) { chunks.push(Buffer.alloc(pad)); offset += pad; }
  chunks.push(buf);
  const entry = { name, type, offset, bytes: buf.length };
  offset += buf.length;
  return entry;
}

const arrays = [];
const put = (name, field, type) => arrays.push(add(name, b64(raw[field]), type));
put('templateVertices', 'templateVertices', 'f32');
put('triangles', 'visibleTriangles', 'u16');
put('templateJoints', 'templateJointPositions', 'f32');
put('boneOrientations', 'boneAlignedOrientations', 'f32');
put('skinJoints', 'sparseSkinJoints', 'u8');
put('skinWeights', 'sparseSkinWeights', 'f32');
put('jointIdentityBasis', 'jointIdentityBasis', 'f32');
put('innerRemap', 'innerRemap', 'u16');
put('innerRegion', 'innerRegion', 'u8');

function packBasis(prefix, basis) {
  const idx = b64(basis.indices);
  const del = b64(basis.deltas);
  const comps = [];
  let start = 0;
  basis.counts.forEach((count, k) => {
    const comp = { count, scale: basis.scales[k] };
    if (count < raw.numVertices) {
      comp.indices = add(`${prefix}${k}i`, idx.subarray(start * 2, (start + count) * 2), 'u16');
    }
    comp.deltas = add(`${prefix}${k}d`, del.subarray(start * 6, (start + count) * 6), 'i16');
    comps.push(comp);
    start += count;
  });
  return comps;
}

const manifest = {
  source: 'GNM Body v' + raw.version + ' (google/gnm, Apache-2.0), website interactive subset',
  numVertices: raw.numVertices,
  numControlJoints: raw.numControlJoints,
  numDeformationJoints: raw.numDeformationJoints,
  numIdentity: raw.numIdentityInteractive,
  numExpression: raw.numExpressionInteractive,
  boneScaleLabels: raw.boneScaleLabels,
  expressionLabels: raw.expressionLabels,
  jointNames: raw.jointNames,
  jointParents: raw.jointParentIndices,
  rigControl: raw.rigControlJointIndices,
  rigTwistDriver: raw.rigTwistDriverIndices,
  rigTwistFraction: raw.rigTwistFractions,
  arrays,
  identity: packBasis('id', raw.identityBasis),
  expression: packBasis('ex', raw.expressionBasis),
};
manifest.totalBytes = offset;

// gnm_body.pack is the same bytes gzipped, for browsers to unzip themselves
// (static hosts such as GitHub Pages don't compress binary files). Its odd
// extension keeps servers from labelling it as gzip-encoded.
const bin = Buffer.concat(chunks);
const pack = zlib.gzipSync(bin, { level: 9 });
manifest.packBytes = pack.length;

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'gnm_body.bin'), bin);
fs.writeFileSync(path.join(outDir, 'gnm_body.pack'), pack);
fs.writeFileSync(path.join(outDir, 'gnm_body.json'), JSON.stringify(manifest));
console.log('wrote', offset, 'bytes of arrays;', JSON.stringify(manifest).length, 'bytes of manifest');
