// South facade glazing. Low floors transmit the actual room rendered behind
// the recessed pane. Closed upper floors use a metric room and cloth return.
const surface = `
  vec3 n=normalize(finishNormal), v=normalize(cameraPosition-finishWorld);
  float cosine=clamp(abs(dot(n,v)),0.,1.);
  vec3 r=reflect(-v,n);
  vec2 skyUv=vec2(atan(r.z,r.x)*.15915494+.5,asin(clamp(r.y,-1.,1.))*.31830989+.5);
  vec3 reflection=texture2D(duskPanorama,skyUv).rgb;
  vec2 uv=clamp(finishUV,0.,1.);
  float along=abs(n.z)>abs(n.x)?finishWorld.x:finishWorld.z;
  float bay=abs(n.z)>abs(n.x)?finishCentre.x:finishCentre.z;
  float gasket=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
  // Small opaque deposits cling to the edge and gather just above the sill.
  float patina=texture2D(graniteSample,vec2(along*1.25,finishWorld.y*.34)).g;
  paneResidue=(.045+.27*(1.-smoothstep(.012,.071,gasket))+
                 .19*(1.-smoothstep(.02,.12,uv.y)))*smoothstep(.24,.68,patina);
  float reflectance=.094+.82*pow(1.-cosine,4.7);
`

export const occupiedGlazing=surface+`
  vec3 wet=vec3(128./255.,128./255.,0.);
  if(distance(cameraPosition,finishWorld)<14. && abs(n.y)<.12) {
    // A 38 by 54 cm field of sub-centimetre beads is fixed to the pane. Only
    // their local normals scatter the reflection; the whole window stays flat.
    vec2 paneMetres=vec2(along,finishWorld.y);
    wet=texture2D(glassWater,paneMetres/vec2(.38,.54)+vec2(cellHash(vec2(bay,2.3)),0.)).rgb;
    float sheltered=1.-.73*smoothstep(.85,1.,uv.y);
    vec3 tangent=abs(n.z)>abs(n.x)?vec3(1.,0.,0.):vec3(0.,0.,1.);
    vec2 slope=(wet.rg-vec2(128./255.))*sheltered;
    vec3 dropletNormal=normalize(n+(tangent*slope.x+vec3(0.,slope.y,0.))*.72);
    r=reflect(-v,dropletNormal);
    skyUv=vec2(atan(r.z,r.x)*.15915494+.5,asin(clamp(r.y,-1.,1.))*.31830989+.5);
    reflection=texture2D(duskPanorama,skyUv).rgb;
    paneResidue+=wet.b*.10;
  }
  if(courtWeight>0. && n.z>.99 && abs(finishCentre.z-31.471)<.04 && bay< -40. && bay> -83.) {
    vec4 proj=courtMatrix*vec4(finishWorld,1.);
    vec2 coord=.5+.5*proj.xy/proj.w;
    vec2 deflection=(wet.rg-vec2(128./255.))*.029;
    vec4 courtyard=texture2D(courtGeometry,clamp(coord+deflection,0.,1.));
    // The transparent capture has premultiplied coverage at leaf silhouettes;
    // unobstructed rays retain the actual dusk panorama.
    reflection=mix(reflection,reflection*(1.-courtyard.a)+courtyard.rgb,courtWeight);
  }
  // Double-glazed units expose the tinted glass edge and spacer at oblique
  // angles. Transmission still reveals the actual occluded objects behind it.
  float edgeTint=(1.-smoothstep(.006,.024,gasket))*(.35+.65*(1.-cosine));
  float absorb=.042+.18*paneResidue+.13*edgeTint;
  float opacity=reflectance+(1.-reflectance)*absorb;
  diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.024,.040,.041),vec3(.016,.078,.066),edgeTint)+.022*paneResidue,duskFinish);
  diffuseColor.a=mix(diffuseColor.a,opacity,duskFinish);
  totalEmissiveRadiance+=duskFinish*reflection*(reflectance/opacity);
`

export const closedGlazing=surface+`
  vec2 normalAxis=abs(n.z)>abs(n.x)?vec2(n.z,0.):vec2(0.,-n.x);
  float tangentView=dot(normalAxis,v.xz);
  float width=max(.25,abs(n.z)>abs(n.x)?paneSize.x:paneSize.z);
  float height=max(.025,paneSize.y);
  float level=floor(finishCentre.y/3.8);
  if(height>6.) {
    // Glazed shafts span multiple storeys in a single instance. Divide the
    // interior at actual floor spacing while preserving the external mullions.
    height=4.16;
    uv.y=fract((finishWorld.y-4.60)/height);
    level=floor((finishWorld.y-4.60)/height);
  }
  vec2 id=vec2(floor((bay+99.)/7.0),level);
  float room=cellHash(id);
  float daylight=cellHash(id+vec2(8.,17.));
  float lit=smoothstep(.79,.94,room);
  vec2 slope=-vec2(tangentView,v.y)/max(.025,cosine)/vec2(width,height);
  // Viewing ray through a reveal, curtain at 0.26 m and the three room surfaces.
  vec2 clothUV=uv+slope*.26;
  vec2 side=(step(vec2(0.),slope)-uv)/((2.*step(vec2(0.),slope)-1.)*max(abs(slope),vec2(.0001)));
  float back=3.0+1.45*daylight;
  // Under MSAA, a pixel centre can fall outside a covered pane edge.
  // A ray intersecting the reveal behind its origin has zero room depth.
  float travel=clamp(min(side.x,side.y),0.,back);
  vec2 hit=uv+slope*travel;
  float ceiling=step(side.y,min(back,side.x)+.001)*step(0.,slope.y);
  float rear=step(back,min(side.x,side.y)+.001);
  float lightBar=ceiling*(1.-smoothstep(.025,.064,abs(hit.x-.53)))*
                 smoothstep(.55,.67,travel)*(1.-smoothstep(2.45,2.66,travel));
  float dado=1.-smoothstep(.25,.29,hit.y);
  vec3 reflectedWall=mix(vec3(.057,.061,.059),vec3(.115,.104,.085),daylight);
  vec3 roomLight=mix(reflectedWall,vec3(.32,.245,.15),lit)*
                 (.31+.28*rear+.26*ceiling+.12*hit.y)*(1.-.30*dado);
  roomLight+=lit*lightBar*vec3(.38,.33,.26);

  float hanging=cellHash(id+vec2(31.,3.));
  float pull=cellHash(vec2(floor(bay*1.9),id.y+21.));
  float cloth=0.;
  float fabricShade=1.;
  if(hanging>.55) {
    // Curtains draw from one or both jambs. Neighbouring windows share a
    // fabric and room light, with folds and openings at the recessed depth.
    float cover=mix(.17,.89,smoothstep(.56,.94,hanging));
    float left=cover*(.34+.37*pull);
    float right=1.-cover+left;
    cloth=1.-smoothstep(left-.015,left+.015,clothUV.x)+smoothstep(right-.015,right+.015,clothUV.x);
    float fold=clothUV.x*width*35.+.5*sin(clothUV.y*2.7+pull*5.);
    fabricShade=.76+.19*cos(fold)*(1.-smoothstep(.5,2.8,fwidth(fold)));
  } else {
    float lowered=mix(.08,.81,daylight)*smoothstep(.13,.47,hanging);
    cloth=smoothstep(1.-lowered-.011,1.-lowered+.011,clothUV.y);
    fabricShade=.91+.06*clothUV.y;
  }
  cloth*=smoothstep(.02,.04,clothUV.y)*(1.-smoothstep(.97,1.,clothUV.y))*step(.26,travel);
  vec3 fabric=mix(vec3(.155,.165,.158),vec3(.24,.205,.163),daylight)*
              (.67+.21*ceiling+.29*lit)*fabricShade;
  roomLight=mix(roomLight,fabric,cloth);
  // Window light falls away towards the back wall. At the gallery the opaque
  // head and two real jambs also restrict the solid angle of sky at the pane.
  float gallery=step(.42,-finishCentre.z)*step(finishCentre.z,-.40)*step(40.,finishCentre.y)*step(-1.,finishCentre.z);
  // The top gallery sees a much smaller patch of real sky through the
  // deep head. A reflected direction towards the soffit terminates there.
  vec2 projected=uv+vec2(dot(r.xz,normalAxis),r.y)/max(.04,abs(dot(r,n)))*.68/vec2(width,height);
  float escaped=smoothstep(-.09,.075,projected.x)*(1.-smoothstep(.925,1.09,projected.x))*
                smoothstep(-.075,.055,projected.y)*(1.-smoothstep(.87,1.06,projected.y));
  reflection*=1.-gallery*(1.-escaped)*.84;
  roomLight*=mix(.69,1.,exp(-.42*travel))*(1.-.54*gallery);
  float reveal=1.-smoothstep(.02,.17,travel);
  roomLight*=1.-.67*reveal;
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.015,.021,.021),duskFinish);
  totalEmissiveRadiance+=duskFinish*(reflection*reflectance+roomLight*(1.-reflectance))*
    (.69+.31*smoothstep(.008,.036,gasket));
`
