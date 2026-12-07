"""Shader compile checks (skipped when glslangValidator is not installed).

* GLSL ES 3.00 (WebGL2): shaders/fullscreen.vert.glsl, shaders/liquid-glass.frag.glsl
* HLSL optics core (Unity): compiled to SPIR-V through glslang's HLSL front end with a test entry point
* AGSL (Android): syntax/type check through a GLSL ES shim (AGSL is not GLSL; this only catches
  syntax/type errors in the shared math, it does not prove RuntimeShader acceptance)
"""
import os
import re
import shutil
import subprocess
import tempfile
import unittest

ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), ".."))
GLSLANG = shutil.which("glslangValidator")


def run(args):
    return subprocess.run(args, capture_output=True, text=True)


@unittest.skipUnless(GLSLANG, "glslangValidator not installed")
class ShaderCompileTests(unittest.TestCase):
    def compile_file(self, src, ext, extra=()):
        d = tempfile.mkdtemp()
        p = os.path.join(d, "shader." + ext)
        shutil.copy(src, p) if os.path.exists(src) else open(p, "w").write(src)
        r = run([GLSLANG, *extra, p])
        shutil.rmtree(d)
        return r

    def test_webgl2_vertex(self):
        r = self.compile_file(os.path.join(ROOT, "shaders", "fullscreen.vert.glsl"), "vert")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_webgl2_fragment(self):
        r = self.compile_file(os.path.join(ROOT, "shaders", "liquid-glass.frag.glsl"), "frag")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_webgl2_fragment_reduced_profiles(self):
        # quality profiles (nexus-glass.js QUALITY_PROFILES) prepend these defines after #version
        src = open(os.path.join(ROOT, "shaders", "liquid-glass.frag.glsl"), encoding="utf-8").read()
        for frost, lens in ((4, 3), (3, 3)):
            variant = src.replace("#version 300 es\n", f"#version 300 es\n#define FROST_TAPS {frost}\n#define LENS_TAPS {lens}\n", 1)
            self.assertNotEqual(variant, src)
            r = self.compile_file(variant, "frag")
            self.assertEqual(r.returncode, 0, f"FROST_TAPS {frost} LENS_TAPS {lens}: " + r.stdout + r.stderr)

    def test_hlsl_core_to_spirv(self):
        core = open(os.path.join(ROOT, "shaders", "unity", "LiquidGlassCore.hlsl")).read()
        src = core + """
float4 NexusCoreTestMain(float4 pos : SV_Position) : SV_Target
{
    NexusGlassMaterial m;
    m.bezel = 15; m.pull = 1.0 / 3.0; m.falloff = 2.5; m.face = float4(0.592, 0.4, 0.0, 0.9);
    m.lighting = float4(0.55, 0.22, 0.045, 0.1); m.lightAxis = float2(0.0, -1.0); m.sharpRim = 0.6;
    m.sharpRegular = float3(0.35, 0.15, 0.8); m.clearVariant = 0.0;
    float2 n;
    float d = NexusShapeDistance(pos.xy - 100.0, float2(80, 26), 26, m.bezel, n);
    NexusGlassSample s = NexusGlassOptics(d, n, 26, 52, 0.0, m);
    float3 c = NexusFinish(NexusFace(float3(0.2, 0.4, 0.6), m.face), s);
    return float4(c + float3(s.offset, s.rimness) * 0.001, s.sharpShare * s.magnify);
}
"""
        d = tempfile.mkdtemp()
        p = os.path.join(d, "core.hlsl")
        open(p, "w").write(src)
        r = run([GLSLANG, "-V", "-D", "-S", "frag", "-e", "NexusCoreTestMain", "-o", os.path.join(d, "core.spv"), p])
        shutil.rmtree(d)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_agsl_through_glsl_shim(self):
        agsl = open(os.path.join(ROOT, "shaders", "android", "liquid_glass.agsl")).read()
        body = re.sub(r"uniform shader content;[^\n]*", "", agsl)
        body = re.sub(r"uniform shader frosted;[^\n]*", "", body)
        body = body.replace("content.eval(", "contentEval(").replace("frosted.eval(", "frostedEval(")
        body = body.replace("half4 main(float2 coord)", "half4 agslMain(float2 coord)")
        shim = """#version 300 es
precision highp float;
#define half float
#define half3 vec3
#define half4 vec4
#define float2 vec2
#define float3 vec3
#define float4 vec4
"""
        tail = """
out vec4 fragColor;
void main() { fragColor = agslMain(gl_FragCoord.xy); }
"""
        helper = ("uniform sampler2D contentTex;\nuniform sampler2D frostedTex;\n"
                  "vec4 contentEval(vec2 p) { return texture(contentTex, p / vec2(textureSize(contentTex, 0))); }\n"
                  "vec4 frostedEval(vec2 p) { return texture(frostedTex, p / vec2(textureSize(frostedTex, 0))); }\n")
        r = self.compile_file(shim + helper + body + tail, "frag")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)


if __name__ == "__main__":
    unittest.main()
