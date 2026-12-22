import * as T from './lib/three.js'
import { group, box, ball, ring, drum, bake, house, shop, tree, ivory, cream, glass, red, gold, blue, navy, walnut, TAU } from './miniatures.js'

export const STEP=TAU/28, ROAD=7.75
const types={start:0x1ac4ed,shop:0xff7763,bank:0xffb431,park:0x40d990,chance:0xb28cf2}
const palette=[red,blue,0x08b7a0,gold,0xff6984]
export function atTile(id, distance=ROAD, h=0) {
  const a=-id*STEP
  return new T.Vector3(Math.sin(a)*distance,h,Math.cos(a)*distance)
}

function water() {
  const material=new T.ShaderMaterial({
    uniforms:{time:{value:0}},
    vertexShader:`varying vec2 p;
      void main(){
        vec4 world=modelMatrix*vec4(position,1.);
        p=world.xz;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader:`varying vec2 p;
      uniform float time;
      float swell(vec2 v){
        return sin(v.x+time*.6)*cos(v.y+v.x*.31)+sin(v.x*1.63-v.y*.51-time*.6)*.6;
      }
      void main(){
        float r=length(p);
        float n=swell(p*vec2(2.,4.));
        float w=swell(p*vec2(5.,12.)+n*.65);
        float edge=r+0.045*n+0.024*w;
        vec3 c=mix(vec3(.15,.89,.85),vec3(.035,.53,.84),smoothstep(9.,16.,edge+n*.16));
        c+=vec3(.024*n+.018*w);
        float ripple=abs(fract(edge*.95-time*.16)-.5);
        c+=.42*(1.-smoothstep(.015,.06,ripple))*(1.-smoothstep(9.8,11.6,edge));
        c+=.35*(1.-smoothstep(9.52,9.72,edge));
        c+=smoothstep(1.32,1.59,w)*vec3(.6,.4,.19);
        gl_FragColor=vec4(c,1.);
      }`
  })
  const m=new T.Mesh(new T.PlaneGeometry(160,160),material)
  m.rotation.x=-Math.PI/2
  m.position.y=-.52
  return m
}

function lighthouse(g) {
  const b=group(g,-1.04,1.15,-1.12)
  drum(b,ivory,0,.11,0,.89,.24,.96,24)
  for(let i=0;i<5;i++) {
    drum(b,i%2===0?ivory:red,0,.5+i*.47,0,.605-i*.046,.475,.922,24)
    if(i%2===0)box(b,navy,0,.5+i*.47,.58-i*.046,.16,.26,.05,true)
  }
  drum(b,navy,0,2.65,0,.64,.16,1,24)
  for(let i=0;i<14;i++)drum(b,navy,Math.sin(i*TAU/14)*.57,2.81,Math.cos(i*TAU/14)*.57,.02,.27)
  ring(b,ivory,0,2.94,0,.58,.045).rotation.x=Math.PI/2
  drum(b,0xffdf78,0,3.05,0,.35,.68)
  for(let i=0;i<6;i++)drum(b,navy,Math.sin(i*TAU/6)*.354,3.05,Math.cos(i*TAU/6)*.354,.02,.68)
  drum(b,red,0,3.52,0,.6,.44,.12,20)
  ball(b,gold,0,3.82,0,.16)
  drum(b,navy,0,4.03,0,.02,.4)
  box(b,red,.23,4.15,0,.48,.24,.036)
}

function ferris(scene,g,updates) {
  const center=[2.7,2.03,-.62]
  const base=group(g,...center)
  base.rotation.y=-.3
  for(const side of [-1,1]) {
    for(const z of [-.22,.22]) box(base,ivory,side*.39,-.936,z,.119,2.06,.118).rotation.z=side*.39
  }
  const wheel=group(scene,...center)
  wheel.rotation.y=-.3
  const axle=group(wheel)
  const rim=group()
  for(const r of [1.42,1.24,.62])ring(rim,ivory,0,0,0,r,.031)
  for(let i=0;i<8;i++)box(rim,ivory,0,0,0,.034,2.82,.036).rotation.z=i*TAU/16
  drum(rim,red,0,0,0,.3,.48,1,20).rotation.x=Math.PI/2
  ball(rim,gold,0,0,.23,.35)
  axle.add(bake(rim))
  const pods=[]
  for(let i=0;i<12;i++) {
    const pod=group(),c=palette[i%5]
    box(pod,c,0,-.171,0,.39,.22,.4,true)
    box(pod,glass,0,0,0,.35,.19,.355,true)
    box(pod,c,0,.109,0,.4,.065,.4,true)
    const mesh=bake(pod)
    pods.push(mesh)
    wheel.add(mesh)
  }
  updates.push(time=>{
    axle.rotation.z=time*.102
    pods.forEach((p,i)=>{
      const a=i*TAU/pods.length+axle.rotation.z
      p.position.set(1.42*Math.sin(a),-1.42*Math.cos(a),0)
    })
  })
}

function sailboat(g,c) {
  box(g,ivory,0,.17,0,1.42,.31,.61,true)
  box(g,c,0,.15,0,1.43,.085,.624,true)
  drum(g,walnut,0,.984,0,.032,1.52)
  box(g,red,.11,1.65,0,.22,.13,.04)
  for(const sign of [-1,1]) {
    const sail=group(g,0,.39,0)
    sail.rotation.y=sign*.31
    const shape=new T.Shape()
    shape.moveTo(.055*sign,0)
    shape.lineTo(sign*.64,0)
    shape.lineTo(sign*.055,1.14)
    shape.closePath()
    const face=new T.Object3D()
    face.userData={shape:new T.ExtrudeGeometry(shape,{depth:.036,bevelEnabled:false}),color:new T.Color(sign<0?ivory:c)}
    sail.add(face)
  }
}

function parasol(g,x,y,z,size,c) {
  const p=group(g,x,y,z,size)
  drum(p,walnut,0,.5,0,.036,1)
  for(let i=0;i<10;i++) {
    const panel=group(p,0,.94,0)
    panel.rotation.y=i*TAU/10
    ball(panel,i%2===0?c:ivory,0,-.068,.29,.363,.1,.72).rotation.x=.34
  }
  ball(p,ivory,0,.99,0,.126)
}

// One fixed base mesh plus a handful of moving mechanisms.
export function buildIsland(scene,state) {
  const updates=[]
  const sea=water()
  scene.add(sea)
  updates.push(t=>sea.material.uniforms.time.value=t)
  const g=group()
  drum(g,0xffda8a,0,-.44,0,9.84,.53,.957,100)
  drum(g,0x80cb48,0,-.191,0,8.57,.237,.985,88)
  drum(g,0xa9da55,0,-.059,0,6.98,.11,1,72)
  drum(g,0xe3ba7c,0,-.055,0,8.67,.07,1,88)
  drum(g,0xffe3a7,0,-.019,0,8.57,.058,1,88)
  drum(g,0xb3dc5c,0,.01,0,6.98,.061,1,72)
  for(const t of state.board) {
    const section=group(g)
    section.rotation.y=-STEP*t.id
    const color=types[t.type] || (t.size==='large'?0xffd263:0xfff4da)
    box(section,t.size==='large'?0xf57d28:0xc88043,0,.036,ROAD,1.534,.19,1.4,true)
    box(section,color,0,.154,ROAD,1.53,.162,1.41,true)
    if(t.type==='chance') {
      const arch=ring(section,ivory,0,.245,ROAD-.044,.217,.26)
      arch.rotation.x=Math.PI/2
      box(section,color,-.157,.267,ROAD+.12,.28,.034,.25)
      ball(section,ivory,0,.24,ROAD+.34,.118,.049,.118)
    } else {
      for(const side of [-1,1]) {
        box(section,t.type==='land'?0xe6b463:ivory,0,.244,ROAD+side*.117,.38,.027,.1,true).rotation.y=-side*.65
      }
    }
    const lot=group(section,0,.035,5.98)
    if(t.type==='start') {
      for(const sign of [-1,1]) {
        drum(lot,ivory,sign*.61,.62,0,.085,1.29)
        drum(lot,red,sign*.61,.37,0,.092,.39)
        ball(lot,gold,sign*.61,1.35,0,.2)
      }
      box(lot,blue,0,1.14,0,1.44,.35,.12,true)
      for(let j=-3;j<=3;j++)box(lot,ivory,j*.163,1.14+(j%2?.07:-.07),.064,.155,.15,.03)
    }
    if(t.type==='park') {
      drum(lot,ivory,0,.126,0,.58,.24,1,24)
      drum(lot,glass,0,.264,0,.51,.063,1,24)
      drum(lot,ivory,0,.5,0,.138,.5)
      drum(lot,glass,0,.74,0,.36,.1)
      ball(lot,0x94faff,0,.92,0,.15,.42,.15)
    }
    if(t.type==='shop')shop(lot,0,.02,0,1.04,red)
    if(t.type==='bank') {
      box(lot,cream,0,.62,0,1.18,1.18,.94)
      for(let j=-2;j<=2;j++)drum(lot,ivory,j*.24,.61,.49,.08,1.014)
      box(lot,gold,0,1.2,0,1.35,.17,1.06)
      ball(lot,blue,0,1.26,0,1.05,.93,.92)
      ball(lot,gold,0,1.79,0,.21)
    }
    if(t.type==='chance') {
      tree(lot,-.32,.01,-.18,1.17,1)
      ball(lot,0x5bc23a,.31,.18,.05,.63,.61,.87)
    }
    const coast=group(section,0,-.157,9.19)
    const n=t.id
    if(n%4===1)parasol(coast,.31,0,.01,.83,palette[n%5])
    if(n%4===2)tree(coast,.17,0,.06,.93,1)
    if(n%4===3) {
      for(let k=0;k<3;k++)ball(coast,k%2?0xaebcc2:0x81969e,.31*k,0,.29,.57,.36+.32*Math.sin(k*3+n),.64,7)
    }
    if(n%7===0){
      for(let j=0;j<10;j++)box(coast,0xd48b46,0,-.012,j*.246,1.13,.1,.222)
      for(let j=0;j<3;j++)for(const x of [-.54,.54])drum(coast,walnut,x,-.09,j*1.046,.087,.64)
    }
    if(n%5===0) {
      const boat=group()
      sailboat(boat,palette[n%4])
      const mesh=bake(boat),pos=atTile(n+.7,11.64)
      mesh.position.copy(pos)
      mesh.rotation.y=-STEP*n+.46
      scene.add(mesh)
      updates.push(time=>{
        mesh.position.y=-.55+.055*Math.sin(time*1.55+n)
        mesh.rotation.z=.07*Math.cos(time*1.69+n)
      })
    }
    const village=group(section,0,.04,4.26)
    if(n%3===0)house(village,0,0,0,.91,palette[(n/3)%5],n%2+1).rotation.y=.21
    else tree(village,.11,0,-.18,.83+.39*(n%5)/4,n%2)
    ball(village,0x52b440,-.39,.17,.41,.64,.58,.52,8)
    ball(village,n%2?0xff7584:0xffdf36,-.43,.38,.57,.223)
  }
  ball(g,0x7dcb3b,-.72,-.25,-1.19,6.03,3.35,5.16,24)
  ball(g,0x3fb551,1.9,.06,-2.38,2.78,2.24,2.78)
  lighthouse(g)
  ferris(scene,g,updates)
  // Follow the slope so terraces and gardens stay above the hillside.
  for(let i=0;i<6;i++) {
    const x=-2.62+i*.786, z=1.34+Math.sin(i*1.28)*.24
    const h=Math.max(.165,1.68*Math.sqrt(Math.max(0,1-((x+.72)/3)**2-((z+.82)/2.58)**2))-.21)
    box(g,0xe7c18b,x,h*.5,z,.76,h,.72,true)
    house(g,x,h,z,.74,palette[(i+2)%5],1+i%2).rotation.y=.44-i*.107
  }
  for(let i=0;i<33;i++){
    const a=i*TAU/33
    const x=-.72+Math.sin(a)*2.05,z=-1.19+Math.cos(a)*1.67
    const y=1.68*Math.sqrt(Math.max(0,1-((x+.72)/3)**2-((z+1.19)/2.58)**2))-.247
    const shrub=group(g,x,y,z,.55+(i%3)*.08)
    ball(shrub,i%2?0x51ad42:0x8bd136,0,0,0,.63,.61,.58,8)
    if(i%3===0)ball(shrub,i%2?0xff6f77:gold,.04,.28,.049,.2)
  }
  for(let i=0;i<13;i++)tree(g,Math.sin(i*2)*3.2,.04,Math.cos(i*2)*3.16,.73+(i%3)*.272,i%2)
  drum(g,cream,0,.062,0,3.54,.042,1,48)
  drum(g,0x8ed044,0,.09,0,3.13,.04,1,48)
  scene.add(bake(g))
  return updates
}

export function estateModel(t,ownerColor) {
  const g=group()
  const large=t.size==='large',w=large?1.414:1.108
  if(t.type==='land') {
    box(g,ownerColor||0xe4a756,0,.099,0,w,.199,large?1.93:1.47,true)
    box(g,ownerColor?0xa5d861:large?0xffdd87:0xbcdf75,0,.199,0,w*.975,.064,large?1.847:1.42,true)
    if(t.level===0){
      for(const x of [-1,1]) {
        for(const z of [-1,1])box(g,ivory,x*w*.43,.376,z*.6,.098,.34,.098)
        box(g,ivory,x*w*.43,.37,0,.06,.09,1.24)
      }
      box(g,walnut,0,.47,0,.094,.6,.08)
      box(g,large?0xf58717:0x29af92,0,.71,0,.724,.46,.107,true)
      box(g,ivory,0,.71,.063,.221,.203,.03)
      for(const i of [-1,1])box(g,ivory,i*.089,.819,.065,.25,.064,.05).rotation.z=-i*.58
      ball(g,0x6ac643,.19,.28,.27,.31,.35,.36)
      ball(g,0xff7287,.19,.465,.31,.108)
    } else {
      const b=group(g,0,.237,0)
      if(t.building==='hotel')house(b,0,0,-.19,1.04,ownerColor,t.level,true)
      else if(t.building==='market'){
        for(let i=0;i<t.level;i++)shop(b,0,0,.45-i*.52,.75,i%2?gold:ownerColor)
        if(t.level>=2)parasol(b,-.4,.03,-.48,.71,gold)
      } else if(t.building==='yard'){
        house(b,-.12,0,-.36,.85,ownerColor,t.level)
        box(b,glass,0,.06,.44,1.21,.107,.774)
        sailboat(group(b,0,.092,.411,.61),ownerColor)
        drum(b,gold,.446,.78,-.27,.064,1.5)
        box(b,gold,.446,1.5,.11,.083,.092,.9)
      } else house(b,0,0,0,.84,ownerColor,t.level)
      drum(b,ivory,-w*.41,.537,.593,.023,1.1)
      box(b,ownerColor,-w*.41+.169,.992,.593,.34,.21,.034)
    }
  }
  if(t.barrierTeam) {
    const buoy=group(g,.48,.228,1.72,.87)
    for(let k=0;k<3;k++)drum(buoy,k===1?ivory:red,0,k*.122+.073,0,.222-k*.04,.13,.8)
    drum(buoy,navy,0,.542,0,.021,.462)
    box(buoy,red,.14,.732,0,.293,.168,.044)
  }
  return bake(g)
}
