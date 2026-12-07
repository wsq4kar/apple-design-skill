// Nexus Design — Liquid Glass for URP UI (uGUI Image / RawImage on a Screen Space - Camera or World Space canvas).
// Samples the scene color behind the element (_CameraOpaqueTexture, enable "Opaque Texture" on the URP asset)
// or a texture you bind yourself as _NexusGlassSource (set _UseCustomSource = 1) — e.g. a blurred capture of
// the UI drawn before the glass (Renderer Feature). Stereo: single-pass instanced safe (TEXTURE2D_X).
// Status: UNTESTED in Unity (authored without an editor in this environment). The optics core
// (LiquidGlassCore.hlsl) is compiled by tests. Expect to adjust include paths for your URP version.
Shader "Nexus/LiquidGlassUI"
{
    Properties
    {
        [PerRendererData] _MainTex ("Sprite Texture", 2D) = "white" {}
        // optics v2 presets mirror components/liquid-glass/glass-material.js (not Apple parameters)
        _Radius ("Corner Radius (px)", Float) = 26
        _Bezel ("Rim Band (px)", Float) = 15
        _Pull ("Rim Pull (share of radius)", Range(0, 0.6)) = 0.3333
        _Falloff ("Rim Falloff", Range(1, 4)) = 2.5
        _Frost ("Frost Sigma (px)", Range(0, 12)) = 8
        _SharpRim ("Clear: Sharp Share At Rim", Range(0, 1)) = 0.6
        _SharpRegular ("Regular Rim Share (amount, from, to)", Vector) = (0.35, 0.15, 0.8, 0)
        _Clear ("Clear Variant", Range(0, 1)) = 0
        _Range ("Dark Face Range (host adapts)", Range(0, 1)) = 1
        _Face ("Face: lift, gain, curve, saturation", Vector) = (0.592, 0.4, 0, 0.9)
        _Lighting ("Lighting: gleam, sheen, shade, hairline", Vector) = (0.55, 0.22, 0.045, 0.1)
        _LightDir ("Light Axis (xy, screen y down)", Vector) = (0, -1, 0, 0)
        _Lift ("Lift (pressed lens) 0..1", Range(0, 1)) = 0
        _Tint ("Tint (rgb, a = amount)", Color) = (1, 1, 1, 0)
        _ReduceTransparency ("Reduce Transparency", Float) = 0
        _Solid ("Solid Fill (Reduce Transparency)", Color) = (0.965, 0.965, 0.972, 1)
        [Toggle] _UseCustomSource ("Use _NexusGlassSource", Float) = 0
        // uGUI stencil / masking support
        _StencilComp ("Stencil Comparison", Float) = 8
        _Stencil ("Stencil ID", Float) = 0
        _StencilOp ("Stencil Operation", Float) = 0
        _StencilWriteMask ("Stencil Write Mask", Float) = 255
        _StencilReadMask ("Stencil Read Mask", Float) = 255
        _ColorMask ("Color Mask", Float) = 15
    }
    SubShader
    {
        Tags { "Queue"="Transparent" "RenderType"="Transparent" "RenderPipeline"="UniversalPipeline" "IgnoreProjector"="True" "CanUseSpriteAtlas"="True" }
        Stencil
        {
            Ref [_Stencil]
            Comp [_StencilComp]
            Pass [_StencilOp]
            ReadMask [_StencilReadMask]
            WriteMask [_StencilWriteMask]
        }
        Cull Off
        ZWrite Off
        ZTest [unity_GUIZTestMode]
        Blend SrcAlpha OneMinusSrcAlpha
        ColorMask [_ColorMask]

        Pass
        {
            Name "NexusLiquidGlass"
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareOpaqueTexture.hlsl"
            #include "LiquidGlassCore.hlsl"

            TEXTURE2D_X(_NexusGlassSource);
            SAMPLER(sampler_NexusGlassSource);

            CBUFFER_START(UnityPerMaterial)
                float _Radius, _Bezel, _Pull, _Falloff, _Frost, _SharpRim, _Lift, _Clear, _Range;
                float4 _SharpRegular;
                float4 _Face, _Lighting, _Tint, _LightDir, _Solid;
                float _ReduceTransparency, _UseCustomSource;
            CBUFFER_END

            struct Attributes
            {
                float4 positionOS : POSITION;
                float4 color : COLOR;
                float2 uv : TEXCOORD0;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };
            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float4 color : COLOR;
                float2 uv : TEXCOORD0;
                float4 screenPos : TEXCOORD1;
                UNITY_VERTEX_OUTPUT_STEREO
            };

            Varyings vert(Attributes v)
            {
                Varyings o = (Varyings)0;
                UNITY_SETUP_INSTANCE_ID(v);
                UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(o);
                o.positionCS = TransformObjectToHClip(v.positionOS.xyz);
                o.uv = v.uv;
                o.color = v.color;
                o.screenPos = ComputeScreenPos(o.positionCS);
                return o;
            }

            float3 SampleSource(float2 uv, float lod)
            {
                if (_UseCustomSource > 0.5)
                    return SAMPLE_TEXTURE2D_X_LOD(_NexusGlassSource, sampler_NexusGlassSource, uv, lod).rgb;
                return SampleSceneColor(uv);
            }

            float3 Frosted(float2 uv, float sigmaPx)
            {
                if (sigmaPx < 0.1) return SampleSource(uv, 0);
                float2 texel = 1.0 / _ScreenParams.xy;
                float3 acc = SampleSource(uv, 0) * 2.0;
                [unroll] for (int k = 0; k < 6; k++)
                {
                    float a = k * 1.0471976 + 0.5236;
                    acc += SampleSource(uv + float2(cos(a), sin(a)) * sigmaPx * 1.2 * texel, 0);
                }
                return acc / 8.0;
            }

            half4 frag(Varyings i) : SV_Target
            {
                UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(i);
                // element size in pixels from UV derivatives (rect-transform aligned quad)
                float2 sizePx = 1.0 / max(float2(length(float2(ddx(i.uv.x), ddy(i.uv.x))), length(float2(ddx(i.uv.y), ddy(i.uv.y)))), 1e-5);
                float2 rel = (i.uv - 0.5) * sizePx; rel.y = -rel.y;     // UV y up -> screen y down
                float2 h = sizePx * 0.5;
                float2 n;
                float d = NexusShapeDistance(rel, h, _Radius, _Bezel, n);
                float coverage = saturate(0.5 - d);
                clip(coverage - 0.001);
                if (_ReduceTransparency > 0.5)
                    return half4(_Solid.rgb, coverage * i.color.a);

                NexusGlassMaterial m;
                m.bezel = _Bezel; m.pull = _Pull; m.falloff = _Falloff; m.face = _Face; m.lighting = _Lighting;
                m.lightAxis = normalize(_LightDir.xy); m.sharpRim = _SharpRim;
                m.sharpRegular = _SharpRegular.xyz; m.clearVariant = _Clear;
                float S = 2.0 * min(h.x, h.y);
                NexusGlassSample s = NexusGlassOptics(d, n, min(_Radius, min(h.x, h.y)), S, _Lift, m);

                float2 screenUV = i.screenPos.xy / i.screenPos.w;
                float2 texel = 1.0 / _ScreenParams.xy;
                float2 centreUV = screenUV - rel * texel * float2(1.0, -1.0);
                float2 atUV = centreUV + (rel / s.magnify + s.offset) * texel * float2(1.0, -1.0);
                float3 frost = Frosted(atUV, _Frost * (1.0 - _Lift));
                float3 sharp = SampleSource(atUV, 0);
                float3 col = lerp(frost, sharp, s.sharpShare);
                col = NexusFaceRange(col, _Face, _Range);
                col = lerp(col, _Tint.rgb, _Tint.a);
                col = NexusFinish(col, s);
                return half4(col, coverage * i.color.a);
            }
            ENDHLSL
        }
    }
    Fallback Off
}
