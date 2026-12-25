// A brute-force path tracer for a Cornell-box-like scene (the one of examples/webgpu-raw), with an
// orbiting camera and the per-pixel data the OIDN 3 filters take. Three entry points trace the
// same primary ray:
//   trace   one path per pixel -> `color` (this frame's sample) and a running mean
//   gbufA   first hit: diffuse albedo, specular albedo, normal, roughness
//   gbufB   first hit: depth, motion to the previous frame, combined albedo
// They are separate passes because a compute stage may only write four storage textures by default.

struct U {
  res: vec4<u32>,            // width, height, frame, samples in the running mean so far
  cam: array<vec4<f32>, 4>,  // position (w: tan of half the vertical field of view), right (w: aspect), up, forward
  prev: array<vec4<f32>, 4>, // the same for the previous frame
  jitter: vec4<f32>,         // xy: offset of the sample from the pixel centre, in pixels. z: 1 = random per pixel instead
}
@group(0) @binding(0) var<uniform> u: U;

@group(1) @binding(0) var prevMean: texture_2d<f32>;
@group(1) @binding(1) var nextMean: texture_storage_2d<rgba16float, write>;
@group(1) @binding(2) var colorOut: texture_storage_2d<rgba16float, write>;

@group(2) @binding(0) var diffuseOut: texture_storage_2d<rgba16float, write>;
@group(2) @binding(1) var specularOut: texture_storage_2d<rgba16float, write>;
@group(2) @binding(2) var normalOut: texture_storage_2d<rgba16float, write>;
@group(2) @binding(3) var roughnessOut: texture_storage_2d<r32float, write>;

@group(3) @binding(0) var depthOut: texture_storage_2d<r32float, write>;
@group(3) @binding(1) var motionOut: texture_storage_2d<rgba32float, write>;
@group(3) @binding(2) var albedoOut: texture_storage_2d<rgba16float, write>;

const PI = 3.14159265;
const MAX_BOUNCES = 6;
const EPS = 1e-3;
const METAL_ROUGHNESS = 0.06;

var<private> rngState: u32;
fn pcg() -> u32 {
  let s = rngState;
  rngState = s * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn rand() -> f32 { return f32(pcg()) / 4294967296.0; }

struct Hit { t: f32, pos: vec3<f32>, normal: vec3<f32>, albedo: vec3<f32>, emission: vec3<f32>, metal: f32 }

fn sphereT(ro: vec3<f32>, rd: vec3<f32>, center: vec3<f32>, r: f32) -> f32 {
  let oc = ro - center;
  let b = dot(oc, rd);
  let disc = b * b - (dot(oc, oc) - r * r);
  if (disc < 0.0) { return -1.0; }
  return -b - sqrt(disc);
}

// one wall: the plane `axis` = `at`, bounded to [-1, 1] on the two other axes
fn wall(ro: vec3<f32>, rd: vec3<f32>, axis: u32, at: f32, tBest: f32) -> f32 {
  if (rd[axis] == 0.0) { return -1.0; }
  let t = (at - ro[axis]) / rd[axis];
  if (t <= EPS || t >= tBest) { return -1.0; }
  let p = ro + t * rd;
  let a = p[(axis + 1u) % 3u]; let b = p[(axis + 2u) % 3u];
  if (abs(a) > 1.0 || abs(b) > 1.0) { return -1.0; }
  return t;
}

// A box on [-1, 1]^3, open at the front (+z). Left wall red, right wall green, a light on the
// ceiling, a glossy metal sphere and a diffuse one.
fn intersect(ro: vec3<f32>, rd: vec3<f32>, hit: ptr<function, Hit>) -> bool {
  var tBest = 1e30;
  var found = false;
  var t = wall(ro, rd, 1u, -1.0, tBest);
  if (t > 0.0) { tBest = t; found = true; (*hit) = Hit(t, ro + t * rd, vec3(0.0, 1.0, 0.0), vec3(0.73), vec3(0.0), 0.0); }
  t = wall(ro, rd, 1u, 1.0, tBest);
  if (t > 0.0) {
    tBest = t; found = true;
    let p = ro + t * rd;
    let isLight = p.x > -0.4 && p.x < 0.4 && p.z > -0.5 && p.z < 0.3;
    (*hit) = Hit(t, p, vec3(0.0, -1.0, 0.0), vec3(0.73), select(vec3(0.0), vec3(20.0, 17.0, 13.0), isLight), 0.0);
  }
  t = wall(ro, rd, 2u, -1.0, tBest);
  if (t > 0.0) { tBest = t; found = true; (*hit) = Hit(t, ro + t * rd, vec3(0.0, 0.0, 1.0), vec3(0.73), vec3(0.0), 0.0); }
  t = wall(ro, rd, 0u, -1.0, tBest);
  if (t > 0.0) { tBest = t; found = true; (*hit) = Hit(t, ro + t * rd, vec3(1.0, 0.0, 0.0), vec3(0.63, 0.06, 0.06), vec3(0.0), 0.0); }
  t = wall(ro, rd, 0u, 1.0, tBest);
  if (t > 0.0) { tBest = t; found = true; (*hit) = Hit(t, ro + t * rd, vec3(-1.0, 0.0, 0.0), vec3(0.14, 0.45, 0.16), vec3(0.0), 0.0); }

  let c0 = vec3(-0.42, -0.62, -0.28);
  t = sphereT(ro, rd, c0, 0.38);
  if (t > EPS && t < tBest) { tBest = t; found = true; let p = ro + t * rd; (*hit) = Hit(t, p, normalize(p - c0), vec3(0.95), vec3(0.0), 1.0); }
  let c1 = vec3(0.44, -0.66, 0.28);
  t = sphereT(ro, rd, c1, 0.34);
  if (t > EPS && t < tBest) { tBest = t; found = true; let p = ro + t * rd; (*hit) = Hit(t, p, normalize(p - c1), vec3(0.78, 0.62, 0.26), vec3(0.0), 0.0); }
  // walls seen from outside the box are black
  if (found && dot((*hit).normal, rd) > 0.0) { (*hit).albedo = vec3(0.0); (*hit).emission = vec3(0.0); (*hit).metal = 0.0; (*hit).normal = -(*hit).normal; }
  return found;
}

fn cosineDir(n: vec3<f32>) -> vec3<f32> {
  let phi = 2.0 * PI * rand();
  let r2 = rand();
  let a = select(vec3(1.0, 0.0, 0.0), vec3(0.0, 1.0, 0.0), abs(n.x) > 0.9);
  let tangent = normalize(cross(a, n));
  let bitan = cross(n, tangent);
  return normalize(tangent * (cos(phi) * sqrt(r2)) + bitan * (sin(phi) * sqrt(r2)) + n * sqrt(1.0 - r2));
}
fn sphereDir() -> vec3<f32> {
  let z = 1.0 - 2.0 * rand();
  let r = sqrt(max(0.0, 1.0 - z * z));
  let ph = 2.0 * PI * rand();
  return vec3(r * cos(ph), r * sin(ph), z);
}

fn seed(gid: vec3<u32>) {
  rngState = (gid.x * 1973u + gid.y * 9277u + u.res.z * 26699u) | 1u;
  pcg(); pcg();
}

// where in the pixel this frame samples, from the pixel centre
fn sampleOffset() -> vec2<f32> {
  if (u.jitter.z > 0.5) { return vec2(rand(), rand()) - vec2(0.5); }
  return u.jitter.xy;
}

fn primaryDir(pixel: vec2<f32>) -> vec3<f32> {
  let uv = pixel / vec2<f32>(u.res.xy);
  let ndc = vec2(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let th = u.cam[0].w;
  return normalize(u.cam[1].xyz * (ndc.x * th * u.cam[1].w) + u.cam[2].xyz * (ndc.y * th) + u.cam[3].xyz);
}

@compute @workgroup_size(8, 8)
fn trace(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= u.res.x || gid.y >= u.res.y) { return; }
  let px = vec2<i32>(gid.xy);
  seed(gid);
  var rd = primaryDir(vec2<f32>(gid.xy) + vec2(0.5) + sampleOffset());
  var ro = u.cam[0].xyz;
  var throughput = vec3(1.0);
  var radiance = vec3(0.0);
  for (var b = 0; b < MAX_BOUNCES; b++) {
    var h: Hit;
    if (!intersect(ro, rd, &h)) { break; }
    radiance += throughput * h.emission;
    if (h.metal > 0.5) { rd = normalize(reflect(rd, h.normal) + METAL_ROUGHNESS * sphereDir()); } else { rd = cosineDir(h.normal); }
    throughput *= h.albedo;
    ro = h.pos + h.normal * EPS;
    if (b >= 2) {
      let p = max(throughput.r, max(throughput.g, throughput.b));
      if (rand() > p) { break; }
      throughput /= max(p, 1e-4);
    }
  }
  radiance = min(radiance, vec3(64.0));
  textureStore(colorOut, px, vec4(radiance, 1.0));
  let prev = textureLoad(prevMean, px, 0).rgb;
  textureStore(nextMean, px, vec4(mix(prev, radiance, 1.0 / (f32(u.res.w) + 1.0)), 1.0));
}

struct First { hit: bool, h: Hit }
fn firstHit(gid: vec3<u32>) -> First {
  seed(gid);
  var h: Hit;
  let found = intersect(u.cam[0].xyz, primaryDir(vec2<f32>(gid.xy) + vec2(0.5) + sampleOffset()), &h);
  return First(found, h);
}

@compute @workgroup_size(8, 8)
fn gbufA(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= u.res.x || gid.y >= u.res.y) { return; }
  let px = vec2<i32>(gid.xy);
  let f = firstHit(gid);
  var diffuse = vec3(0.0); var specular = vec3(0.0); var normal = vec3(0.0); var roughness = 1.0;
  if (f.hit) {
    normal = f.h.normal;
    if (f.h.metal > 0.5) { specular = f.h.albedo; roughness = METAL_ROUGHNESS; } else { diffuse = f.h.albedo; }
  }
  textureStore(diffuseOut, px, vec4(diffuse, 1.0));
  textureStore(specularOut, px, vec4(specular, 1.0));
  textureStore(normalOut, px, vec4(normal, 1.0));
  textureStore(roughnessOut, px, vec4(roughness, 0.0, 0.0, 1.0));
}

@compute @workgroup_size(8, 8)
fn gbufB(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= u.res.x || gid.y >= u.res.y) { return; }
  let px = vec2<i32>(gid.xy);
  let f = firstHit(gid);
  var depth = 1000.0; var motion = vec3(0.0); var albedo = vec3(0.0);
  if (f.hit) {
    albedo = f.h.albedo;
    depth = dot(f.h.pos - u.cam[0].xyz, u.cam[3].xyz);
    // where this point was on screen in the previous frame, without jitter, minus where it is now
    let v = f.h.pos - u.prev[0].xyz;
    let z = dot(v, u.prev[3].xyz);
    let th = u.prev[0].w;
    let ndc = vec2(dot(v, u.prev[1].xyz) / (z * th * u.prev[1].w), dot(v, u.prev[2].xyz) / (z * th));
    let was = vec2((ndc.x + 1.0) * 0.5, (1.0 - ndc.y) * 0.5) * vec2<f32>(u.res.xy);
    let now = vec2<f32>(gid.xy) + vec2(0.5) + u.jitter.xy;
    motion = vec3(was - now, z - depth);
  }
  textureStore(depthOut, px, vec4(depth, 0.0, 0.0, 1.0));
  textureStore(motionOut, px, vec4(motion, 1.0));
  textureStore(albedoOut, px, vec4(albedo, 1.0));
}
