#version 300 es
precision highp float;
uniform sampler2D surface, tiles;
uniform highp sampler2DArray detail;
uniform mat3 basis;
uniform vec2 center, size;
uniform float radius, k;
out vec4 pixel;

vec3 layerColor(vec3 base, float id, int sides, vec2 tile, vec2 dx, vec2 dy, float weight) {
  if (id < 0. || weight <= 0.) return base;
  vec2 st = fract(tile);
  vec2 start = st + vec2(sides&1,sides&4);
  vec2 end = 1.-st + vec2(sides&2,sides&8);
  vec2 margin = min(start,end);
  float edge = smoothstep(0.,.055,min(margin.x,margin.y));
  vec3 local = textureGrad(detail,vec3(st,id),dx*vec2(20.,10.),dy*vec2(20.,10.)).rgb;
  return mix(base,local,weight*edge);
}

void main() {
  // Ray / sphere intersection, inverse of camera().project.
  vec2 uv = (gl_FragCoord.xy - vec2(center.x, size.y-center.y)) / radius;
  float r2 = dot(uv,uv);
  float sky = (sqrt(r2)-1.)*radius;
  if (sky > 1. + radius*.019) discard;
  float rim = sqrt(max(0.,1.-r2));
  float z = (k*r2 + (1.-k*k)*rim)/(1.-k*k+k*k*r2);
  vec3 n = vec3(uv*(1.-k*z)/sqrt(1.-k*k), z);
  vec3 world = basis*n;
  vec2 pos = vec2(atan(world.x,world.z)/6.2831853 + .5, .5-asin(clamp(world.y,-1.,1.))/3.14159265);
  // Continuous longitude derivatives prevent a mip seam at the date line.
  vec2 dx = dFdx(pos), dy = dFdy(pos);
  dx.x -= round(dx.x);
  dy.x -= round(dy.x);
  vec3 raw = textureGrad(surface,pos,dx*.704,dy*.704).rgb;
  vec2 tile = vec2(fract(pos.x),clamp(pos.y,0.,.999999))*vec2(24.,12.);
  vec4 layers = floor(texelFetch(tiles,ivec2(tile*4.),0)*255.+.5);
  float zoom = radius/min(size.x,size.y);
  raw = layerColor(raw,layers.r-1.,int(layers.b),tile,dx,dy,smoothstep(.76,1.9,zoom));
  raw = layerColor(raw,layers.g-1.,int(layers.a),tile*4.,dx*4.,dy*4.,smoothstep(2.65,5.,zoom));
  float sea = smoothstep(.007,.065,raw.b-raw.g) * (1.-smoothstep(.27,.5,raw.r));
  vec3 water = raw*vec3(.39,.52,.5) + vec3(.002,.029,.056);
  vec3 land = pow(raw,vec3(.88,.88,.94))*vec3(1.32,1.27,1.16);
  // Soft direct illumination plus diffuse light on the nightward limb.
  float sun = dot(n,vec3(-.49,.54,.685));
  float diffuse = .25 + .86*pow(max(0.,sun+.13),.76);
  // The ocean picks up a broad, muted reflection close to the sun.
  vec3 eye = normalize(vec3(0.,0.,1.)-k*n);
  vec3 halfway = normalize(eye+vec3(-.49,.54,.685));
  float reflection = pow(max(0.,dot(halfway,n)),54.);
  water += vec3(.06,.077,.089)*reflection;
  vec3 color = mix(land,water,sea) * diffuse;
  vec3 highlight = max(color-.73,0.);
  color -= highlight*highlight/(highlight+.22);
  float grazing = pow(1.-rim,5.);
  vec3 rayleigh = vec3(.24,.47,.82)*(.27+.86*max(0.,sun));
  color = mix(color,rayleigh,.68*grazing);
  color += vec3(.47,.62,.72)*max(0.,sun)*pow(1.-rim,22.);
  float alpha = exp(-max(0.,sky)*340./radius);
  pixel = vec4(color*alpha,alpha);
}
