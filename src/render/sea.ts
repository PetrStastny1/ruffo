// The sea, from the quays out to the horizon. All its patterns are fixed to the world, so they slide by with everything else.

export const SEA_VERT = `varying vec3 vPos;
void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vPos = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`

export const SEA_FRAG = `uniform float uTime, uHaze, uColour, uGlint, uWaterAmount, uNight; uniform vec3 uLand, uHazeColour, uWater, uAir; uniform vec2 uMoon; varying vec3 vPos;
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0 - 2.0*f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
// Long flat strokes, twice as big at twice the distance.
float strokes(vec2 at, float dist){
  float l = log2(max(dist, 8.0)), k = exp2(floor(l)), f = fract(l);
  vec2 drift = vec2(uTime*0.35, 0.0);
  float a = noise((at + drift)/k*vec2(2.2, 9.0) + floor(l)*17.0), b = noise((at + drift)/k*vec2(1.1, 4.5) + (floor(l) + 1.0)*17.0);
  return mix(a, b, f);
}
void main(){
  float d = max(-vPos.z, 0.0), dist = cameraPosition.z - vPos.z, near = 1.0 - smoothstep(6.0, 42.0, d);
  // Turquoise shallows by the quays, deeper blue further out, a lighter band before the horizon.
  vec3 col = mix(vec3(0.07, 0.66, 0.72), vec3(0.09, 0.60, 0.77), smoothstep(0.5, 11.0, d));
  col = mix(col, vec3(0.19, 0.65, 0.86), smoothstep(10.0, 60.0, d));
  col = mix(col, vec3(0.30, 0.69, 0.91), smoothstep(60.0, 420.0, d));
  float s = strokes(vPos.xz, dist);
  col *= 1.0 + (s - 0.5) * 0.17 * smoothstep(8.0, 40.0, d) * (1.0 - 0.6*smoothstep(300.0, 2500.0, d));
  // Long lazy streaks of light, and small glints on top.
  float bend = sin(vPos.x*0.35 + uTime*0.25) * 1.4;
  float s1 = sin(vPos.z*2.3 + bend + sin(vPos.x*0.8 - uTime*0.4)*0.9);
  float streak = smoothstep(0.86, 1.0, s1) * (0.5 + 0.5*sin(vPos.x*1.1 + vPos.z*0.6 + uTime*0.7));
  float glint = smoothstep(0.9, 1.0, sin(vPos.x*1.3 + uTime*1.6) * sin(vPos.z*1.9 - uTime*1.1));
  float far = smoothstep(0.76, 0.86, s) * smoothstep(20.0, 60.0, d) * (1.0 - smoothstep(200.0, 900.0, d));
  // Recoloured the way the land is (its colours are linear), then the light on the waves.
  col = pow(col, vec3(2.2));
  col = mix(col, uAir, 0.5*smoothstep(500.0, 9000.0, d));
  col = mix(vec3(dot(col, vec3(0.3, 0.55, 0.15))), col, uColour) * uLand;
  col = mix(col, uWater*(0.55 + 0.45*smoothstep(3.0, 30.0, d)), uWaterAmount);
  col = mix(col, uHazeColour, uHaze * (1.0 - exp(-d/110.0)) * (1.0 - 0.45*uWaterAmount));
  if (uNight > 0.0) {
    // The moon's road on the water.
    float off = (vPos.x - cameraPosition.x)/dist - uMoon.x;
    col += vec3(0.42, 0.50, 0.62) * uNight * exp(-off*off*220.0) * smoothstep(0.52, 0.85, s) * smoothstep(10.0, 60.0, d);
  }
  col = pow(col, vec3(1.0/2.2));
  col += (streak*0.10 + glint*0.14) * near * uGlint + far*0.07*uGlint;
  gl_FragColor = vec4(col, 1.0);
}`
