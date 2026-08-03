export const oceanVertexShader = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorldPos;
  varying vec3 vNormal;

  void main() {
    vec2 p = position.xz;
    float t = uTime;
    // Layered swells: two fast chop octaves + two long slow rolls make the
    // surface read as open ocean instead of a single repeating sine.
    float w = sin(p.x * 0.02 + t * 1.3) * 0.7
            + sin(p.y * 0.017 - t * 1.1) * 0.55
            + sin((p.x + p.y) * 0.008 + t * 0.7) * 1.0
            + sin(p.x * 0.004 + t * 0.4) * 1.2
            + sin(p.y * 0.005 - t * 0.35) * 1.0;

    vec3 pos = position;
    pos.y += w;

    vec4 worldPos = modelMatrix * vec4(pos, 1.0);
    vWorldPos = worldPos.xyz;
    vNormal = normalize(normalMatrix * normal);

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

export const oceanFragmentShader = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform float uTime;

  varying vec3 vWorldPos;
  varying vec3 vNormal;

  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - max(dot(vNormal, viewDir), 0.0), 2.5);

    // Cheap sky-reflection approximation: the higher you look up a wave,
    // the more it mirrors the pale horizon/zenith.
    vec3 skyRefl = mix(uShallowColor, vec3(0.55, 0.75, 0.9), pow(max(viewDir.y, 0.0), 0.4));
    vec3 base = mix(uDeepColor, skyRefl, fresnel);

    // Sun glint.
    float spec = pow(max(dot(reflect(-uSunDir, vNormal), viewDir), 0.0), 55.0);
    vec3 color = base + uSunColor * spec * 1.4;

    // Subtle high-frequency sparkle (jittered, cheap hash).
    float sparkle = fract(sin(dot(vWorldPos.xz * 0.5 + uTime, vec2(12.9898, 78.233))) * 43758.5453);
    color += smoothstep(0.986, 1.0, sparkle) * 0.3;

    gl_FragColor = vec4(color, 1.0);
  }
`;