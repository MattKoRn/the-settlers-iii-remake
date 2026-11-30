/*
 * 2x xBRZ shader from pixagram-blockchain/pixagram-upscaler, MIT.
 * Pinned revision: 9ab5377a91ab4454123e97858b680939c7385e80, src/xbrz-shaders.ts.
 * Full license: third-party/pixagram-xbrz-LICENSE.txt.
 */
/**
 * xBRZ Shader Constants
 * Separated from renderer for cleaner code organization
 */

export const XBRZ_VERTEX_SHADER = `#version 300 es
layout(location = 0) in vec2 position;
uniform vec2 uInputRes;
// uFlipY: 0.0 -> orientation for top-down readPixels output;
//         1.0 -> orientation for direct canvas / ImageBitmap presentation.
// Applied before the neighbour taps are derived, so the whole 5x5 kernel
// stays consistent in input-texture space.
uniform float uFlipY;

out vec2 vTexCoord;
out vec4 t1;
out vec4 t2;
out vec4 t3;
out vec4 t4;
out vec4 t5;
out vec4 t6;
out vec4 t7;

void main() {
    vTexCoord = position * 0.5 + 0.5;
    vTexCoord.y = mix(vTexCoord.y, 1.0 - vTexCoord.y, uFlipY);
    gl_Position = vec4(position, 0.0, 1.0);

    vec2 ps = vec2(1.0) / uInputRes;
    float dx = ps.x;
    float dy = ps.y;

    // Pre-calculate texture lookups
    t1 = vTexCoord.xxxy + vec4(-dx, 0.0, dx, -2.0 * dy);
    t2 = vTexCoord.xxxy + vec4(-dx, 0.0, dx, -dy);
    t3 = vTexCoord.xxxy + vec4(-dx, 0.0, dx, 0.0);
    t4 = vTexCoord.xxxy + vec4(-dx, 0.0, dx, dy);
    t5 = vTexCoord.xxxy + vec4(-dx, 0.0, dx, 2.0 * dy);
    t6 = vTexCoord.xyyy + vec4(-2.0 * dx, -dy, 0.0, dy);
    t7 = vTexCoord.xyyy + vec4( 2.0 * dx, -dy, 0.0, dy);
}`;

const FRAG_HEADER = `#version 300 es
precision highp float;

uniform sampler2D uTex;
uniform vec2 uInputRes;
uniform float uEqualColorTolerance;
uniform float uCenterDirectionBias;
uniform float uSteepDirectionThreshold;
uniform float uDominantDirectionThreshold;

in vec2 vTexCoord;
in vec4 t1, t2, t3, t4, t5, t6, t7;
out vec4 FragColor;

#define BLEND_NONE 0
#define BLEND_NORMAL 1
#define BLEND_DOMINANT 2
#define LUMINANCE_WEIGHT 1.0

float DistYCbCr(vec4 pixA, vec4 pixB) {
    const vec3 w = vec3(0.2627, 0.6780, 0.0593);
    const float scaleB = 0.5 / (1.0 - w.b);
    const float scaleR = 0.5 / (1.0 - w.r);
    vec3 diff = pixA.rgb - pixB.rgb;
    float Y = dot(diff, w);
    float Cb = scaleB * (diff.b - Y);
    float Cr = scaleR * (diff.r - Y);
    float rgbDist = sqrt(((LUMINANCE_WEIGHT * Y) * (LUMINANCE_WEIGHT * Y)) + (Cb * Cb) + (Cr * Cr));

    // Factor in alpha difference (matching Rust implementation)
    // Weight RGB distance by minimum alpha, add alpha difference as penalty
    float a1 = pixA.a;
    float a2 = pixB.a;
    if (a1 < a2) {
        return a1 * rgbDist + (a2 - a1);
    } else {
        return a2 * rgbDist + (a1 - a2);
    }
}

// Exact pixel identity (all four channels). Texel values are exact multiples
// of 1/255, so vec4 equality is exact; it replaces a reduce(rgb) packing that
// ignored alpha and, near 65536 in f32, could not tell apart colours one blue
// step apart. Matches the Rust engine's whole-pixel comparisons.
//
// IsPixEqual below is the *tolerance* test (Zenju's eq()), used by the
// insular-pixel / L-shape rules; the line-shape test uses exact identity.
bool IsPixEqual(vec4 pixA, vec4 pixB) {
    return (DistYCbCr(pixA, pixB) < uEqualColorTolerance);
}

bool IsBlendingNeeded(ivec4 blend) {
    return (blend.x != BLEND_NONE || blend.y != BLEND_NONE || blend.z != BLEND_NONE || blend.w != BLEND_NONE);
}

// Alpha-weighted blend matching Rust's gradient_rgba function
// front = pixel to blend towards, back = current pixel, t = blend factor (M/N in Rust)
vec4 alphaBlend(vec4 back, vec4 front, float t) {
    // If no blending requested, return back unchanged
    if (t < 0.001) {
        return back;
    }

    // Weight by alpha: front contributes (front.a * t), back contributes (back.a * (1-t))
    float weight_front = front.a * t;
    float weight_back = back.a * (1.0 - t);
    float weight_sum = weight_front + weight_back;

    if (weight_sum < 0.001) {
        return vec4(0.0);
    }

    // RGB is weighted by alpha contribution
    vec3 rgb = (front.rgb * weight_front + back.rgb * weight_back) / weight_sum;
    // Alpha is the sum of weights (matches Rust: weight_sum / N, but we're already normalized)
    float alpha = weight_sum;

    return vec4(rgb, alpha);
}

`;

export const XBRZ_FRAG_2X = FRAG_HEADER + `
#define M_PI 3.1415926535897932384626433832795

// ScalePixel now takes vec4 arrays to preserve Alpha
void ScalePixel(ivec4 blend, vec4 k[9], inout vec4 dst[4]) {
    // Original xBRZ: dist(f,g) and dist(h,c) for line detection
    float fg = DistYCbCr(k[1], k[4]);  // dist(f, g)
    float hc = DistYCbCr(k[3], k[8]);  // dist(h, c)
    // shallow_line: neq(e,g) && neq(d,g), steep_line: neq(e,c) && neq(b,c)
    bool haveShallowLine = (uSteepDirectionThreshold * fg <= hc) && (k[0] != k[4]) && (k[5] != k[4]);
    bool haveSteepLine   = (uSteepDirectionThreshold * hc <= fg) && (k[0] != k[8]) && (k[7] != k[8]);
    bool needBlend = (blend.z != BLEND_NONE);
    bool doLineBlend = (blend.z >= BLEND_DOMINANT ||
        !((blend.y != BLEND_NONE && !IsPixEqual(k[0], k[4])) ||
          (blend.w != BLEND_NONE && !IsPixEqual(k[0], k[8])) ||
          (IsPixEqual(k[4], k[3]) && IsPixEqual(k[3], k[2]) && IsPixEqual(k[2], k[1]) && IsPixEqual(k[1], k[8]) && !IsPixEqual(k[0], k[2]))));

    vec4 blendPix = (DistYCbCr(k[0], k[1]) <= DistYCbCr(k[0], k[3])) ? k[1] : k[3];
    dst[1] = alphaBlend(dst[1], blendPix, (needBlend && doLineBlend && haveSteepLine) ? 0.25 : 0.00);
    dst[2] = alphaBlend(dst[2], blendPix, (needBlend) ? ((doLineBlend) ? ((haveShallowLine) ? ((haveSteepLine) ? 5.0/6.0 : 0.75) : ((haveSteepLine) ? 0.75 : 0.50)) : 1.0 - (M_PI/4.0)) : 0.00);
    dst[3] = alphaBlend(dst[3], blendPix, (needBlend && doLineBlend && haveShallowLine) ? 0.25 : 0.00);
}

void main() {
    vec4 src[25]; // vec4 for Alpha
    src[21] = texture(uTex, t1.xw); src[22] = texture(uTex, t1.yw); src[23] = texture(uTex, t1.zw);
    src[ 6] = texture(uTex, t2.xw); src[ 7] = texture(uTex, t2.yw); src[ 8] = texture(uTex, t2.zw);
    src[ 5] = texture(uTex, t3.xw); src[ 0] = texture(uTex, t3.yw); src[ 1] = texture(uTex, t3.zw);
    src[ 4] = texture(uTex, t4.xw); src[ 3] = texture(uTex, t4.yw); src[ 2] = texture(uTex, t4.zw);
    src[15] = texture(uTex, t5.xw); src[14] = texture(uTex, t5.yw); src[13] = texture(uTex, t5.zw);
    src[19] = texture(uTex, t6.xy); src[18] = texture(uTex, t6.xz); src[17] = texture(uTex, t6.xw);
    src[ 9] = texture(uTex, t7.xy); src[10] = texture(uTex, t7.xz); src[11] = texture(uTex, t7.xw);


    ivec4 blendResult = ivec4(BLEND_NONE);

    // Corner Checks use full vec4 for proper alpha handling
    if (!((src[0] == src[1] && src[3] == src[2]) || (src[0] == src[3] && src[1] == src[2]))) {
        float d1 = DistYCbCr(src[4], src[0]) + DistYCbCr(src[0], src[8]) + DistYCbCr(src[14], src[2]) + DistYCbCr(src[2], src[10]) + (uCenterDirectionBias * DistYCbCr(src[3], src[1]));
        float d2 = DistYCbCr(src[5], src[3]) + DistYCbCr(src[3], src[13]) + DistYCbCr(src[7], src[1]) + DistYCbCr(src[1], src[11]) + (uCenterDirectionBias * DistYCbCr(src[0], src[2]));
        blendResult.z = ((d1 < d2) && (src[0] != src[1]) && (src[0] != src[3])) ? (((uDominantDirectionThreshold * d1) < d2) ? BLEND_DOMINANT : BLEND_NORMAL) : BLEND_NONE;
    }
    if (!((src[5] == src[0] && src[4] == src[3]) || (src[5] == src[4] && src[0] == src[3]))) {
        float d1 = DistYCbCr(src[17], src[5]) + DistYCbCr(src[5], src[7]) + DistYCbCr(src[15], src[3]) + DistYCbCr(src[3], src[1]) + (uCenterDirectionBias * DistYCbCr(src[4], src[0]));
        float d2 = DistYCbCr(src[18], src[4]) + DistYCbCr(src[4], src[14]) + DistYCbCr(src[6], src[0]) + DistYCbCr(src[0], src[2]) + (uCenterDirectionBias * DistYCbCr(src[5], src[3]));
        blendResult.w = ((d1 > d2) && (src[0] != src[5]) && (src[0] != src[3])) ? (((uDominantDirectionThreshold * d2) < d1) ? BLEND_DOMINANT : BLEND_NORMAL) : BLEND_NONE;
    }
    if (!((src[7] == src[8] && src[0] == src[1]) || (src[7] == src[0] && src[8] == src[1]))) {
        float d1 = DistYCbCr(src[5], src[7]) + DistYCbCr(src[7], src[23]) + DistYCbCr(src[3], src[1]) + DistYCbCr(src[1], src[9]) + (uCenterDirectionBias * DistYCbCr(src[0], src[8]));
        float d2 = DistYCbCr(src[6], src[0]) + DistYCbCr(src[0], src[2]) + DistYCbCr(src[22], src[8]) + DistYCbCr(src[8], src[10]) + (uCenterDirectionBias * DistYCbCr(src[7], src[1]));
        blendResult.y = ((d1 > d2) && (src[0] != src[7]) && (src[0] != src[1])) ? (((uDominantDirectionThreshold * d2) < d1) ? BLEND_DOMINANT : BLEND_NORMAL) : BLEND_NONE;
    }
    if (!((src[6] == src[7] && src[5] == src[0]) || (src[6] == src[5] && src[7] == src[0]))) {
        float d1 = DistYCbCr(src[18], src[6]) + DistYCbCr(src[6], src[22]) + DistYCbCr(src[4], src[0]) + DistYCbCr(src[0], src[8]) + (uCenterDirectionBias * DistYCbCr(src[5], src[7]));
        float d2 = DistYCbCr(src[19], src[5]) + DistYCbCr(src[5], src[3]) + DistYCbCr(src[21], src[7]) + DistYCbCr(src[7], src[1]) + (uCenterDirectionBias * DistYCbCr(src[6], src[0]));
        blendResult.x = ((d1 < d2) && (src[0] != src[5]) && (src[0] != src[7])) ? (((uDominantDirectionThreshold * d1) < d2) ? BLEND_DOMINANT : BLEND_NORMAL) : BLEND_NONE;
    }

    vec4 dst[4];
    dst[0] = src[0]; dst[1] = src[0]; dst[2] = src[0]; dst[3] = src[0];

    if (IsBlendingNeeded(blendResult)) {
        vec4 k[9]; vec4 tempDst3;
        // 0 deg
        k[0]=src[0]; k[1]=src[1]; k[2]=src[2]; k[3]=src[3]; k[4]=src[4]; k[5]=src[5]; k[6]=src[6]; k[7]=src[7]; k[8]=src[8];
        ScalePixel(blendResult, k, dst);
        // 90 deg
        k[1]=src[7]; k[2]=src[8]; k[3]=src[1]; k[4]=src[2]; k[5]=src[3]; k[6]=src[4]; k[7]=src[5]; k[8]=src[6];
        tempDst3 = dst[3]; dst[3] = dst[2]; dst[2] = dst[1]; dst[1] = dst[0]; dst[0] = tempDst3;
        ScalePixel(blendResult.wxyz, k, dst);
        // 180 deg
        k[1]=src[5]; k[2]=src[6]; k[3]=src[7]; k[4]=src[8]; k[5]=src[1]; k[6]=src[2]; k[7]=src[3]; k[8]=src[4];
        tempDst3 = dst[3]; dst[3] = dst[2]; dst[2] = dst[1]; dst[1] = dst[0]; dst[0] = tempDst3;
        ScalePixel(blendResult.zwxy, k, dst);
        // 270 deg
        k[1]=src[3]; k[2]=src[4]; k[3]=src[5]; k[4]=src[6]; k[5]=src[7]; k[6]=src[8]; k[7]=src[1]; k[8]=src[2];
        tempDst3 = dst[3]; dst[3] = dst[2]; dst[2] = dst[1]; dst[1] = dst[0]; dst[0] = tempDst3;
        ScalePixel(blendResult.yzwx, k, dst);
        // Rotate back
        tempDst3 = dst[3]; dst[3] = dst[2]; dst[2] = dst[1]; dst[1] = dst[0]; dst[0] = tempDst3;
    }

    vec2 f = step(0.5, fract(vTexCoord * uInputRes));
    vec4 res = mix(mix(dst[0], dst[1], f.x), mix(dst[3], dst[2], f.x), f.y);
    FragColor = res;
}`;
