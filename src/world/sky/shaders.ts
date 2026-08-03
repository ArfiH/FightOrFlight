export const skyVertexShader = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Fraunhofer-ish atmosphere approximation: a soft ground-haze -> horizon ->
// zenith gradient, plus the sun as a bright disc with a wide warm corona.
// It's a single cheap fragment shader on a texture-less dome, so the whole
// sky costs one draw call with O(1) math per pixel.
export const skyFragmentShader = /* glsl */ `
  uniform vec3 uTopColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uGroundColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uSunGlowPow;
  uniform float uSunSizePow;

  varying vec3 vWorldPos;

  void main() {
    vec3 dir = normalize(vWorldPos);
    float h = dir.y;

    // Aliased zenith->horizon falloff.
    vec3 color = mix(uHorizonColor, uTopColor, smoothstep(0.0, 0.7, h));

    // A little ground haze hovers just below the horizon line.
    color = mix(uGroundColor, color, smoothstep(-0.06, 0.03, h));

    // Sun: wide soft corona + a tight bright solar disc.
    float sunDot = max(dot(dir, uSunDir), 0.0);
    color += uSunColor * pow(sunDot, uSunGlowPow);
    color += uSunColor * 1.6 * pow(sunDot, uSunSizePow);

    gl_FragColor = vec4(color, 1.0);
  }
`;