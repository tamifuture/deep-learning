"""Prepare the runtime sky and its diffuse lighting from a local CC0 Radiance HDR."""
import argparse
import hashlib
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

SOURCE_HASH = "273003109ca1cfb798ce6b96e09ac8440f763d0ef0c376bbe77492613540b4a3"
RAIN_BREAK_HASH = "799e6fa9a58dfbec1426d62486aa87fa097a85cf16bb121c79f9ee1125a54288"
LUMA = np.array([.2126, .7152, .0722])
SURFACES = Path(__file__).resolve().parents[1] / "src/campus/surfaces"


def specular_atlas(radiance, out):
    """Importance sample GGX in world space for the outdoor roughness response."""
    height, width, levels = 128, 256, 6
    az, el = np.meshgrid(((np.arange(width)+.5)/width-.5)*2*np.pi,
                         (.5-(np.arange(height)+.5)/height)*np.pi)
    n = np.stack((np.cos(el)*np.cos(az), np.sin(el), np.cos(el)*np.sin(az)), axis=-1)
    t = np.stack((-np.sin(az), np.zeros_like(az), np.cos(az)), axis=-1)
    b = np.cross(n, t)
    def lookup(direction):
        u=(np.arctan2(direction[:,:,2], direction[:,:,0])/(2*np.pi)+.5)*radiance.shape[1]-.5
        v=(.5-np.arcsin(direction[:,:,1].clip(-1,1))/np.pi)*radiance.shape[0]-.5
        return cv2.remap(radiance, u.astype('f'), v.clip(0,radiance.shape[0]-1).astype('f'),
                         cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
    strips = []
    for level in range(levels):
        alpha = max(.015, level/(levels-1))**2
        total, weight = np.zeros_like(n), np.zeros((height,width,1))
        samples=144
        for i in range(samples):
            xi=(i+.5)/samples
            phi=2*np.pi*((i*.61803398875)%1)
            c=np.sqrt((1-xi)/(1+(alpha**2-1)*xi))
            h=c*n+np.sqrt(1-c*c)*(np.cos(phi)*t+np.sin(phi)*b)
            ray=2*c*h-n
            ndotl=max(0,2*c*c-1)
            total+=lookup(ray)*ndotl
            weight+=ndotl
        # Shared sqrt encoding with a four-stop ceiling, no RGBE interpolation artifacts.
        strips.append(np.uint8((np.sqrt(np.clip(total/weight,0,16)/16)*255).round()))
    Image.fromarray(np.concatenate(strips)).save(out/'rain-break-specular.png', optimize=True)


def prepare(source, out):
    data = source.read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    rain_break = digest == RAIN_BREAK_HASH
    if digest not in (SOURCE_HASH, RAIN_BREAK_HASH):
        raise ValueError("Expected the 2K Belfast Sunset or Industrial Sunset (Pure Sky) HDR")
    rgb = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_ANYDEPTH | cv2.IMREAD_COLOR)[:, :, ::-1]
    h, w = rgb.shape[:2]
    lat = (np.pi/2 - (np.arange(h)+.5)*np.pi/h)[:, None]
    lon = ((np.arange(w)+.5)*2*np.pi/w - np.pi)[None, :]
    raw_y = rgb[:h//2] @ LUMA
    sun_row, sun_col = np.unravel_index(raw_y.argmax(), raw_y.shape)
    # Rotate the bright horizon to the established campus light azimuth.
    # Rotate around the horizon only. At this azimuth the distant library
    # still occludes part of the court, while the southern opening admits
    # longitudinal sunlight between its real piers.
    azimuth = np.deg2rad(115) if rain_break else np.arctan2(113, -115)
    shift = round((azimuth-lon[0, sun_col])*w/(2*np.pi))
    rgb = np.roll(rgb, shift, axis=1)
    # Temper the purple camera cast under a wet overcast sky. White-balance the
    # incoming radiance before deriving either the backdrop or the lighting.
    rgb *= np.array([1.01, 1.0, .985] if rain_break else [.94, 1.07, .94], dtype=np.float32)
    rgb *= (.28 if rain_break else .37) / np.median(raw_y)
    light = rgb @ LUMA
    y = np.broadcast_to(np.sin(lat), (h, w))
    # Shallow rain haze at the optical horizon joins the model's distance fog.
    haze = ((.16 if rain_break else .40)*np.exp(-(y/.072)**2))[:, :, None]
    rgb = rgb*(1-haze)+np.array([.38,.40,.44])*haze
    # The lower half of a pure-sky file contains a mirrored sky. Supply local
    # diffuse ground bounce there so walls and glazing don't reflect clouds below grade.
    ground = np.array([.089, .082, .068])
    t = np.clip(-y/.07, 0, 1)
    t = (t*t*(3-2*t))[:, :, None]
    radiance = rgb*(1-t)+ground*t
    display = radiance/(1+(.80 if rain_break else 1)*(radiance @ LUMA)[:, :, None])
    srgb = np.where(display<=.0031308, 12.92*display, 1.055*display**(1/2.4)-.055)
    out.mkdir(exist_ok=True, parents=True)
    filename = 'rain-break.jpg' if rain_break else 'belfast-dusk.jpg'
    Image.fromarray((np.clip(srgb,0,1)*255+.5).astype(np.uint8)).save(out/filename, quality=93, optimize=True)
    if rain_break:
        az=lon[0,(sun_col+shift)%w]
        el=lat[sun_row,0]
        sun=[np.cos(az)*np.cos(el),np.sin(el),np.sin(az)*np.cos(el)]
        (out/'rain-break-sun.json').write_text(json.dumps(np.round(sun,8).tolist())+'\n',encoding='utf8')
        # Store genuine scene radiance for the display pass.  A logarithmic
        # RGB transfer keeps the dark rain clouds and hot western opening in
        # one ordinary, filterable LDR texture.  It must be sampled as data.
        encoded = np.log2(1 + np.clip(radiance, 0, 127)) / 7
        Image.fromarray(np.uint8(encoded * 255 + .5)).save(
            out/'rain-break-radiance.webp', lossless=True, method=6)
        # Angular transmission proxy from the photographed bank around the
        # opening. Projected into the sun's plane at runtime. Its deployment
        # scale is artistic; no meteorological depth was measured on site.
        west = round((azimuth/(2*np.pi)+.5)*w)
        ix = np.arange(west-round(w*.19),west+round(w*.19)) % w
        window = np.log1p((radiance[round(h*.30):round(h*.493),ix] @ LUMA))
        broad = cv2.GaussianBlur(window.astype('f'),(0,0),8)
        low,high = np.percentile(broad,[12,90])
        transmission=np.clip((broad-low)/(high-low),0,1)
        Image.fromarray(np.uint8(cv2.resize(transmission,(256,128),interpolation=cv2.INTER_AREA)*255+.5)).save(
            out/'rain-break-cloud-window.png',optimize=True)
        # The narrow solar disc has its own shadow-casting directional light.
        # Preserve bright horizon clouds while excluding this direct-light peak.
        sky_luma=radiance @ LUMA
        capped=radiance*np.minimum(1,4.5/np.maximum(sky_luma,.001))[:,:,None]
        specular_atlas(capped.astype('f'),out)

    # Integrate the low-frequency incident radiance sine-weighted on the unit
    # sphere. Limit just the tiny warm hotspot, represented by the directional light.
    cap = np.percentile(light[:h//2], 96)
    diffuse = radiance*np.minimum(1,cap/np.maximum(radiance @ LUMA,.0001))[:, :, None]
    weight = np.cos(lat)*(2*np.pi/w)*(np.pi/h)
    up = np.sum((diffuse @ LUMA)*np.maximum(y,0)*weight)
    diffuse *= (1.10 if rain_break else 1.30)/up
    x, z = np.cos(lat)*np.cos(lon), np.cos(lat)*np.sin(lon)
    basis = [.282095, .488603*y, .488603*z, .488603*x,
             1.092548*x*y, 1.092548*y*z, .315392*(3*z*z-1), 1.092548*x*z, .546274*(x*x-y*y)]
    coeff = [np.sum(diffuse*(weight*b)[:, :, None],axis=(0,1)).round(7).tolist() for b in basis]
    name = 'rain-break-irradiance.json' if rain_break else 'dusk-irradiance.json'
    (out/name).write_text(json.dumps(coeff,indent=2)+'\n',encoding='utf8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('--out', type=Path, default=SURFACES)
    args = parser.parse_args()
    prepare(args.source, args.out)
