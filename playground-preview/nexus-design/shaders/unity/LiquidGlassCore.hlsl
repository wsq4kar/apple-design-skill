// Nexus Design — Liquid Glass optics v2 core (HLSL, engine-agnostic). Same model as
// shaders/liquid-glass.frag.glsl and components/liquid-glass/glass-optics.js:
//   continuous corners (polar Hermite transition ported from Glass HQ, MIT (c) 2026 Glass HQ),
//   rim pull r * pull * (1 - t)^falloff, lifted lens min(0.155 S, 0.45 band) (1 - t)^2 over 0.18 S (monotonic rim cap),
//   luma face tone (lift, gain, curve, saturation), thin two-sided specular bevel, sheen, flank shade.
// Pure functions, no Unity macros: compiled standalone by tests/test_shaders_compile.py (glslang -> SPIR-V).
// Status: compiled; not run inside Unity in this environment.
#ifndef NEXUS_LIQUID_GLASS_CORE_INCLUDED
#define NEXUS_LIQUID_GLASS_CORE_INCLUDED

#define NEXUS_HALF_PI 1.5707963
#define NEXUS_SQUIRCLE 0.8125
static const float3 NEXUS_LUMA = float3(0.2126, 0.7152, 0.0722);

float2 NexusTransition(float s, float psi)
{
    float pa = NEXUS_HALF_PI - 0.7853982 * s;
    float span = NEXUS_HALF_PI + atan(s) - pa;
    if (s < 1e-3 || psi <= pa) return float2(1.0, 0.0);
    float u = saturate((psi - pa) / span);
    float root = sqrt(1.0 + s * s);
    float m1 = s * root * span;
    float s2 = s * s;
    float k1 = s2 * (-0.76417 + s * (0.00658 + s * (1.63745 - 0.77474 * s)));
    float k2 = s2 * (0.29963 + s * (-0.15395 + s * (0.60184 + 0.57503 * s)));
    float u2 = u * u;
    float v = 1.0 - u;
    float hermite = (2.0 * u2 * u - 3.0 * u2 + 1.0) + (3.0 * u2 - 2.0 * u2 * u) * root + (u2 * u - u2) * m1;
    float dHermite = (6.0 * u2 - 6.0 * u) + (6.0 * u - 6.0 * u2) * root + (3.0 * u2 - 2.0 * u) * m1;
    float bump = u2 * v * v;
    float dBump = 2.0 * u * v * v - 2.0 * u2 * v;
    return float2(hermite + k1 * bump + k2 * bump * u, (dHermite + k1 * dBump + k2 * (dBump * u + bump)) / span);
}

// signed distance (px, < 0 inside) and outward normal of a continuous-corner rectangle
float NexusShapeDistance(float2 rel, float2 h, float rIn, float bezel, out float2 normal)
{
    float2 side = float2(rel.x < 0.0 ? -1.0 : 1.0, rel.y < 0.0 ? -1.0 : 1.0);
    float r = min(rIn, min(h.x, h.y));
    float sTop = r > 1e-3 ? clamp(h.x / r - 1.0, 0.0, NEXUS_SQUIRCLE) : 0.0;
    float sSide = r > 1e-3 ? clamp(h.y / r - 1.0, 0.0, NEXUS_SQUIRCLE) : 0.0;
    float2 q = rel * side - (h - r);
    float edge = max(q.x, q.y) - r;
    float span = length(q);
    float phi = atan2(q.y, q.x);
    if (r > 1e-3 && span > 1e-4 && phi >= -atan(sSide) && phi <= NEXUS_HALF_PI + atan(sTop))
    {
        float2 u = q / span;
        float2 sh = phi > 0.7853982 ? NexusTransition(sTop, phi) : NexusTransition(sSide, NEXUS_HALF_PI - phi) * float2(1.0, -1.0);
        float slope = sh.y / sh.x;
        float stretch = sqrt(1.0 + slope * slope);
        float curved = (span - r * sh.x) / stretch;
        // the normal must come from the branch that wins the max() (Codex audit round 3: corners
        // where the flat edge is nearer were bent diagonally)
        if (curved >= edge)
        {
            normal = (u - slope * float2(-u.y, u.x)) / stretch * side;
            return curved;
        }
        normal = (q.x > q.y ? float2(1.0, 0.0) : float2(0.0, 1.0)) * side;
        return edge;
    }
    if (max(q.x, q.y) > 0.0)
    {
        normal = (q.x > q.y ? float2(1.0, 0.0) : float2(0.0, 1.0)) * side;
        return edge;
    }
    float2 w = exp((q - max(q.x, q.y)) / max(bezel * 0.35, 1.0));
    normal = normalize(w * side);
    return edge;
}

struct NexusGlassMaterial
{
    float bezel; float pull; float falloff;     // rim
    float4 face;                                // lift, gain, curve, saturation
    float4 lighting;                            // gleam, sheen, shade, hairline
    float2 lightAxis;                           // unit, screen y down
    float sharpRim;                             // clear glass: sharp share = sharpRim * rimness
    float3 sharpRegular;                        // regular: amount * smoothstep(from, to, rimness) = (0.35, 0.15, 0.8)
    float clearVariant;                         // 0 regular, 1 clear
};

// size response (glass-material.js `size`): S = shorter side in CSS px / dp
void NexusSizeTuned(float S, out float bezel, out float sigma, out float shadowSigma)
{
    float k = smoothstep(44.0, 160.0, S);
    bezel = lerp(10.0, 18.0, k);
    sigma = lerp(8.0, 12.0, k);
    shadowSigma = lerp(2.0, 5.0, k);
}

struct NexusGlassSample
{
    float2 offset;      // px to add to the backdrop lookup (inward pull)
    float rimness;      // 0 inside .. 1 at the rim
    float sharpShare;   // how much of the sharp (unfrosted) backdrop to keep
    float shade;        // multiplier
    float add;          // screen-blended light
    float magnify;      // > 1 while lifted
};

NexusGlassSample NexusGlassOptics(float d, float2 n, float radius, float S, float lift, NexusGlassMaterial m)
{
    NexusGlassSample o;
    float within = max(-d, 0.0);
    float band = clamp(m.bezel, 1.0, radius);
    float tb = saturate(within / band);
    // amplitude capped so within + pull stays monotonic (no folded strokes at the rim)
    float amp = min(radius * m.pull, 0.85 * band / m.falloff);
    float pullBody = amp * pow(1.0 - tb, m.falloff);
    float lensBand = max(0.18 * S, 1.0);
    float tl = saturate(within / lensBand);
    float lensCurve = (1.0 - tl) * (1.0 - tl);
    float lensAmp = min(0.155 * S, 0.45 * lensBand);
    float pull = min(lerp(pullBody, lensAmp * lensCurve, lift), 0.45 * S);
    o.offset = -n * pull;
    o.rimness = saturate(pull / max(lerp(amp, lensAmp, lift), 1e-3));
    float shareClear = saturate(m.sharpRim * o.rimness);
    float shareRegular = saturate(m.sharpRegular.x * smoothstep(m.sharpRegular.y, m.sharpRegular.z, o.rimness));
    o.sharpShare = lerp(lerp(shareRegular, shareClear, m.clearVariant), 1.0, lift);
    o.magnify = 1.0 + 0.05 * lift;
    float facing = dot(n, m.lightAxis);
    float flank = 1.0 - abs(facing);
    float bump = smoothstep(0.0, 7.0, within) * (1.0 - smoothstep(7.0, 18.0, within));
    float flankBand = 1.0 - smoothstep(5.0, 17.0, within);
    o.shade = 1.0 - saturate(m.lighting.z * (max(facing, 0.0) * bump + flank * flankBand));
    float tilt = (1.0 - saturate(within / 1.2)) * NEXUS_HALF_PI;
    float3 surface = float3(n * sin(tilt), cos(tilt));
    float gleam = m.lighting.x * (pow(max(dot(surface, float3(m.lightAxis, 0.0)), 0.0), 3.0)
                               + 0.6 * pow(max(dot(surface, float3(-m.lightAxis, 0.0)), 0.0), 3.0));
    float carried = 1.0 - saturate(within / 4.0);   // sheen band 4 px, far side 0.25 (glass-material.js)
    float sheen = m.lighting.y * (pow(max(facing, 0.0), 3.0) + 0.25 * pow(max(-facing, 0.0), 3.0)) * carried;
    o.add = saturate(gleam + sheen);   // screen-blended in NexusFinish
    return o;
}

// range: dark-face luma multiplier from the host's backdrop statistics (1 = none), see nexus-glass.js
float3 NexusFaceRange(float3 c, float4 face, float range)
{
    float l = dot(c, NEXUS_LUMA);
    float3 toned = c + face.x + l * (face.y - face.z * l) - l;
    float tl = dot(toned, NEXUS_LUMA);
    return saturate(tl.xxx + (toned - tl.xxx) * face.w) * range;
}

float3 NexusFace(float3 c, float4 face)
{
    float l = dot(c, NEXUS_LUMA);
    float3 toned = c + face.x + l * (face.y - face.z * l) - l;
    float tl = dot(toned, NEXUS_LUMA);
    return saturate(tl.xxx + (toned - tl.xxx) * face.w);
}

float3 NexusFinish(float3 seen, NexusGlassSample s)
{
    seen *= s.shade;
    return seen + (1.0 - seen) * s.add;   // screen blend of light
}

#endif
